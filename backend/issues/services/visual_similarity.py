"""
Visual and textual similarity computation for duplicate civic issue detection.

Combines fast deterministic computer-vision descriptors (dHash perceptual hash,
HSV color histogram, and 4x4 Sobel edge energy grid) with optional Gemini
multimodal/text embeddings when GEMINI_API_KEY is configured.
"""

from io import BytesIO
import logging
import math
import re
from typing import Any, Dict, List, Optional, Sequence

import cv2
from django.conf import settings
from google import genai
from google.genai import types
import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)

STOPWORDS = {
    'a', 'an', 'the', 'and', 'or', 'is', 'are', 'was', 'were', 'in', 'on', 'at',
    'to', 'of', 'for', 'with', 'near', 'by', 'from', 'this', 'that', 'there',
    'here', 'very', 'large', 'small', 'issue', 'problem', 'civic', 'reported',
}


def _compute_dhash(gray_img: np.ndarray, hash_size: int = 8) -> str:
    resized = cv2.resize(gray_img, (hash_size + 1, hash_size), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]
    bits = ''.join('1' if bit else '0' for bit in diff.flatten())
    return f'{int(bits, 2):016x}'


def _dhash_similarity(hex_a: str, hex_b: str) -> float:
    if not hex_a or not hex_b:
        return 0.0
    try:
        xor = int(hex_a, 16) ^ int(hex_b, 16)
        hamming = xor.bit_count()
        return max(0.0, 1.0 - (hamming / 64.0))
    except ValueError:
        return 0.0


def _cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    arr_a = np.asarray(vec_a, dtype=np.float32)
    arr_b = np.asarray(vec_b, dtype=np.float32)
    norm_a = float(np.linalg.norm(arr_a))
    norm_b = float(np.linalg.norm(arr_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    cos = float(np.dot(arr_a, arr_b) / (norm_a * norm_b))
    return max(0.0, min(1.0, cos))


def _maybe_compute_gemini_embedding(
    image_bytes: Optional[bytes],
    text_summary: str,
) -> Optional[List[float]]:
    """
    Optionally request an embedding vector from Gemini when GEMINI_API_KEY is configured.
    Falls back cleanly to None on missing key, model capability mismatch, or API errors.
    """
    api_key = getattr(settings, 'GEMINI_API_KEY', '').strip()
    if not api_key or not text_summary.strip():
        return None
    embedding_model = getattr(settings, 'GEMINI_EMBEDDING_MODEL', 'gemini-embedding-001')
    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=8000),
        )
        # Embed clean semantic description text (guaranteed support in gemini-embedding-001)
        resp = client.models.embed_content(
            model=embedding_model,
            contents=text_summary[:1500],
        )
        embeddings = getattr(resp, 'embeddings', None) or []
        if embeddings and getattr(embeddings[0], 'values', None):
            return [round(float(x), 6) for x in embeddings[0].values[:256]]
    except Exception as exc:
        logger.debug('Optional Gemini embedding skipped: %s', exc)
    return None


def compute_visual_signature(
    image_bytes: bytes,
    semantic_text: str = '',
    include_gemini_embedding: bool = False,
) -> Dict[str, Any]:
    """
    Extract a compact, JSON-serializable visual + optional embedding signature from image bytes.
    """
    pil_img = Image.open(BytesIO(image_bytes)).convert('RGB')
    rgb = np.array(pil_img)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    resized = cv2.resize(bgr, (128, 128), interpolation=cv2.INTER_AREA)

    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    dhash = _compute_dhash(gray)

    # 32-bin HSV histogram (8 H x 2 S x 2 V)
    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1, 2], None, [8, 2, 2], [0, 180, 0, 256, 0, 256]).flatten()
    hist_norm = np.linalg.norm(hist)
    if hist_norm > 0:
        hist = hist / hist_norm

    # 4x4 spatial Sobel edge energy grid (16 features)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.sqrt(gx ** 2 + gy ** 2)
    edge_grid: List[float] = []
    cell = 32
    for r in range(4):
        for c in range(4):
            patch = mag[r * cell:(r + 1) * cell, c * cell:(c + 1) * cell]
            edge_grid.append(float(np.mean(patch)))
    edge_arr = np.asarray(edge_grid, dtype=np.float32)
    edge_norm = float(np.linalg.norm(edge_arr))
    if edge_norm > 0:
        edge_arr = edge_arr / edge_norm

    signature: Dict[str, Any] = {
        'dhash': dhash,
        'hsv_hist': [round(float(x), 5) for x in hist.tolist()],
        'edge_grid': [round(float(x), 5) for x in edge_arr.tolist()],
    }

    if include_gemini_embedding and semantic_text.strip():
        emb = _maybe_compute_gemini_embedding(image_bytes, semantic_text)
        if emb:
            signature['text_embedding'] = emb

    return signature


def compare_visual_signatures(sig_a: Optional[Dict[str, Any]], sig_b: Optional[Dict[str, Any]]) -> float:
    """Compare two visual signatures and return a normalized similarity score in [0.0, 1.0]."""
    if not sig_a or not sig_b:
        return 0.0

    dhash_sim = _dhash_similarity(sig_a.get('dhash', ''), sig_b.get('dhash', ''))
    hist_sim = _cosine_similarity(sig_a.get('hsv_hist', []), sig_b.get('hsv_hist', []))
    edge_sim = _cosine_similarity(sig_a.get('edge_grid', []), sig_b.get('edge_grid', []))

    cv_score = (0.40 * dhash_sim) + (0.35 * hist_sim) + (0.25 * edge_sim)

    emb_a = sig_a.get('text_embedding')
    emb_b = sig_b.get('text_embedding')
    if emb_a and emb_b:
        emb_sim = _cosine_similarity(emb_a, emb_b)
        return round(max(0.0, min(1.0, 0.65 * cv_score + 0.35 * emb_sim)), 4)

    return round(max(0.0, min(1.0, cv_score)), 4)


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r'[a-z0-9]+', (text or '').lower())
    return [tok for tok in tokens if len(tok) > 1 and tok not in STOPWORDS]


def compute_text_similarity(text_a: str, text_b: str) -> float:
    """Compute normalized token Jaccard + bigram overlap similarity between two issue descriptions."""
    tokens_a = _tokenize(text_a)
    tokens_b = _tokenize(text_b)
    if not tokens_a or not tokens_b:
        return 0.0

    set_a = set(tokens_a)
    set_b = set(tokens_b)
    union = set_a | set_b
    jaccard = len(set_a & set_b) / len(union) if union else 0.0

    bigrams_a = set(zip(tokens_a, tokens_a[1:])) if len(tokens_a) > 1 else set()
    bigrams_b = set(zip(tokens_b, tokens_b[1:])) if len(tokens_b) > 1 else set()
    bigram_union = bigrams_a | bigrams_b
    bigram_sim = len(bigrams_a & bigrams_b) / len(bigram_union) if bigram_union else jaccard

    # Also compare character 3-gram cosine on short titles/descriptions
    str_a = ' '.join(tokens_a)
    str_b = ' '.join(tokens_b)
    if len(str_a) >= 3 and len(str_b) >= 3:
        grams_a = {str_a[i:i + 3] for i in range(len(str_a) - 2)}
        grams_b = {str_b[i:i + 3] for i in range(len(str_b) - 2)}
        gram_union = grams_a | grams_b
        char_sim = len(grams_a & grams_b) / len(gram_union) if gram_union else 0.0
    else:
        char_sim = jaccard

    score = (0.45 * jaccard) + (0.30 * bigram_sim) + (0.25 * char_sim)
    return round(max(0.0, min(1.0, score)), 4)

