"""
Idempotent management command to seed realistic CivicLens demo departments,
citizen/government accounts, sample issues with realistic synthetic photos,
duplicate groups, confirmations, assignments, and audit histories.
"""

from datetime import timedelta
from io import BytesIO
import random

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from accounts.models import CitizenProfile, Department, GovernmentStaff, User
from issues.models import (
    AiAnalysisStatus,
    Assignment,
    CivicIssue,
    DuplicateGroup,
    IssueCategory,
    IssueConfirmation,
    IssueImage,
    IssueReport,
    IssueSeverity,
    IssueStatus,
    StatusHistory,
)
from issues.services.visual_similarity import compute_visual_signature


def _render_demo_photo(kind: str) -> bytes:
    """Render clean, recognizable synthetic civic photography for demo data."""
    w, h = 640, 420
    img = Image.new('RGB', (w, h), (42, 48, 58))
    draw = ImageDraw.Draw(img)
    rng = random.Random(hash(kind) & 0xFFFF)

    if kind in {'pothole', 'pothole_dup', 'damaged_road', 'repaired_road'}:
        # Sky/curb strip + textured asphalt
        draw.rectangle([0, 0, w, 75], fill=(168, 198, 224))
        draw.rectangle([0, 75, w, 98], fill=(155, 160, 165))
        draw.rectangle([0, 98, w, h], fill=(64, 68, 76))
        for _ in range(900):
            x = rng.randint(0, w - 1)
            y = rng.randint(100, h - 1)
            c = rng.randint(52, 88)
            draw.point((x, y), fill=(c, c + 2, c + 5))
        # Lane markings
        draw.rectangle([50, 160, 170, 174], fill=(235, 210, 110))
        draw.rectangle([420, 160, 560, 174], fill=(235, 210, 110))
        if kind == 'repaired_road':
            draw.ellipse([190, 215, 450, 345], fill=(45, 49, 55), outline=(85, 92, 100), width=4)
            draw.rectangle([20, 360, 620, 390], fill=(34, 139, 94))
        elif kind == 'damaged_road':
            draw.line([(90, 240), (260, 275), (410, 250), (540, 310)], fill=(25, 26, 30), width=8)
            draw.line([(210, 200), (260, 275), (320, 365)], fill=(30, 31, 35), width=6)
        else:
            # Deep asphalt pothole with gravel & muddy puddle center
            draw.ellipse([180, 205, 460, 350], fill=(95, 85, 72), outline=(30, 32, 36), width=6)
            draw.ellipse([205, 225, 435, 330], fill=(38, 36, 34))
            draw.ellipse([235, 250, 395, 312], fill=(74, 88, 92))
            if kind == 'pothole_dup':
                draw.ellipse([250, 260, 380, 305], fill=(82, 95, 98))

    elif kind == 'electric_pole':
        draw.rectangle([0, 0, w, 290], fill=(175, 206, 232))
        draw.rectangle([0, 290, w, h], fill=(92, 100, 95))
        # Tilted concrete pole + crossarm + hanging cables
        draw.polygon([(310, 40), (336, 42), (305, 390), (275, 390)], fill=(185, 188, 190))
        draw.line([(255, 95), (390, 115)], fill=(90, 95, 100), width=10)
        draw.arc([100, 95, 370, 265], start=0, end=180, fill=(30, 30, 35), width=4)
        draw.arc([320, 110, 590, 280], start=10, end=170, fill=(25, 25, 30), width=4)
        draw.ellipse([300, 185, 338, 225], fill=(235, 165, 35))

    elif kind == 'drain':
        draw.rectangle([0, 0, w, 130], fill=(140, 150, 158))
        draw.rectangle([0, 130, w, h], fill=(75, 82, 88))
        draw.rectangle([150, 185, 490, 285], fill=(42, 46, 50), outline=(120, 126, 132), width=5)
        for gx in range(170, 480, 32):
            draw.line([(gx, 190), (gx, 280)], fill=(110, 114, 118), width=5)
        # Overflowing dark stagnant water puddle
        draw.ellipse([120, 240, 535, 385], fill=(78, 96, 84))
        draw.ellipse([180, 265, 460, 355], fill=(64, 82, 72))

    elif kind == 'garbage':
        draw.rectangle([0, 0, w, 190], fill=(186, 204, 214))
        draw.rectangle([0, 190, w, h], fill=(118, 114, 102))
        # Overflowing municipal bin + scattered bags
        draw.rectangle([210, 135, 410, 315], fill=(38, 108, 72), outline=(24, 72, 48), width=5)
        for bx, by, r, col in [
            (170, 290, 48, (45, 48, 52)),
            (265, 310, 52, (62, 66, 70)),
            (375, 295, 55, (52, 56, 62)),
            (465, 315, 42, (215, 195, 135)),
            (295, 120, 44, (55, 60, 66)),
        ]:
            draw.ellipse([bx - r, by - r // 2, bx + r, by + r // 2], fill=col)

    elif kind == 'water_leak':
        draw.rectangle([0, 0, w, 140], fill=(165, 175, 185))
        draw.rectangle([0, 140, w, h], fill=(68, 74, 82))
        draw.rectangle([260, 190, 355, 245], fill=(145, 92, 65), outline=(95, 58, 38), width=4)
        draw.ellipse([140, 215, 520, 380], fill=(70, 140, 188))
        draw.ellipse([215, 235, 410, 330], fill=(110, 178, 222))

    else:  # streetlight
        draw.rectangle([0, 0, w, h], fill=(22, 32, 54))
        draw.rectangle([0, 300, w, h], fill=(38, 44, 56))
        draw.rectangle([305, 70, 325, 360], fill=(120, 128, 138))
        draw.line([(315, 80), (415, 95)], fill=(135, 142, 152), width=8)
        draw.ellipse([390, 88, 440, 114], fill=(80, 85, 95))

    buf = BytesIO()
    img.save(buf, format='JPEG', quality=88)
    return buf.getvalue()


class Command(BaseCommand):
    help = 'Seed demo departments, citizen/staff users, realistic civic issues, duplicates, and audit logs.'

    @transaction.atomic
    def handle(self, *args, **options):
        if CivicIssue.objects.exists():
            self.stdout.write(self.style.WARNING('Demo data already exists. Skipping seed.'))
            return

        # 1. Departments
        departments_spec = [
            ('Roads & Infrastructure', 'ROADS', 'Potholes, asphalt resurfacing, footpaths, and road medians.', 'roads@civiclens.gov', 48),
            ('Street Lighting & Electrical', 'ELECTRICAL', 'Electric poles, overhead lines, transformers, and streetlights.', 'electrical@civiclens.gov', 24),
            ('Sanitation & Solid Waste', 'SANITATION', 'Garbage clearance, illegal dumping, and street sweeping.', 'sanitation@civiclens.gov', 24),
            ('Drainage & Sewerage', 'DRAINAGE', 'Stormwater drains, culverts, and sewer overflow.', 'drainage@civiclens.gov', 36),
            ('Water Supply & Pipelines', 'WATER', 'Burst mains, street valve leaks, and potable water distribution.', 'water@civiclens.gov', 24),
            ('General Municipal Services', 'GENERAL', 'Other public safety and municipal maintenance tasks.', 'support@civiclens.gov', 72),
        ]
        depts = {}
        for name, code, desc, email, sla in departments_spec:
            dept, _ = Department.objects.get_or_create(
                code=code,
                defaults={'name': name, 'description': desc, 'contact_email': email, 'sla_hours': sla},
            )
            depts[code] = dept

        # 2. Citizens
        citizens = {}
        citizen_specs = [
            ('ananya_sharma', 'ananya@civiclens.demo', 'Ananya', 'Sharma', 'Indiranagar 2nd Stage', 'Bengaluru'),
            ('rohan_patel', 'rohan@civiclens.demo', 'Rohan', 'Patel', 'Koramangala 4th Block', 'Bengaluru'),
            ('meera_iyer', 'meera@civiclens.demo', 'Meera', 'Iyer', 'MG Road Ward 111', 'Bengaluru'),
        ]
        for uname, email, fn, ln, ward, city in citizen_specs:
            user, created = User.objects.get_or_create(
                username=uname,
                defaults={
                    'email': email,
                    'first_name': fn,
                    'last_name': ln,
                    'role': User.Role.CITIZEN,
                    'phone_number': '+91 98450 11223',
                },
            )
            if created:
                user.set_password('Citizen@1234')
                user.save()
            CitizenProfile.objects.get_or_create(
                user=user,
                defaults={'ward_or_area': ward, 'city': city, 'trust_score': 1.4, 'verified_reports_count': 2},
            )
            citizens[uname] = user

        # 3. Government Staff
        staff_map = {}
        staff_specs = [
            ('inspector_roads', 'roads.inspector@civiclens.gov', 'Vikram', 'Rao', User.Role.STAFF, 'ROADS', 'EMP-RDS-104', 'Senior Road Inspector', 'Central Zone'),
            ('officer_water', 'water.officer@civiclens.gov', 'Priya', 'Menon', User.Role.STAFF, 'WATER', 'EMP-WTR-209', 'Municipal Water Engineer', 'East Zone'),
            ('officer_sanitation', 'sanitation.officer@civiclens.gov', 'Arjun', 'Nair', User.Role.STAFF, 'SANITATION', 'EMP-SAN-312', 'Sanitation Supervisor', 'South Zone'),
            ('civic_admin', 'admin@civiclens.gov', 'Kavita', 'Deshmukh', User.Role.ADMIN, 'GENERAL', 'EMP-ADM-001', 'Smart City Operations Lead', 'All Zones'),
        ]
        for uname, email, fn, ln, role, dept_code, emp_id, desig, zone in staff_specs:
            user, created = User.objects.get_or_create(
                username=uname,
                defaults={'email': email, 'first_name': fn, 'last_name': ln, 'role': role, 'is_staff': role == User.Role.ADMIN},
            )
            if created:
                user.set_password('Staff@1234')
                user.save()
            staff_obj, _ = GovernmentStaff.objects.get_or_create(
                user=user,
                defaults={
                    'department': depts[dept_code],
                    'employee_id': emp_id,
                    'designation': desig,
                    'assigned_zone': zone,
                },
            )
            staff_map[uname] = staff_obj

        now = timezone.now()
        # 4. Issues around Bengaluru center (12.9716, 77.5946) + 1 outside 5km radius
        issues_spec = [
            {
                'title': 'Deep Pothole Near Church Street Junction',
                'description': 'A wide, water-filled pothole in the middle lane causing two-wheelers to swerve dangerously near Church Street metro exit.',
                'category': IssueCategory.POTHOLE,
                'severity': IssueSeverity.HIGH,
                'status': IssueStatus.IN_PROGRESS,
                'dept': 'ROADS',
                'staff': 'inspector_roads',
                'lat': 12.9752,
                'lng': 77.6041,
                'address': 'Church Street & Brigade Rd Junction, Bengaluru',
                'ward': 'Shanthala Nagar Ward',
                'reporter': 'ananya_sharma',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.94,
                'action': 'Barricade lane, pump out standing water, and apply cold-mix asphalt patch within 24 hours.',
                'photo_kind': 'pothole',
                'days_ago': 3,
                'duplicate_from': 'rohan_patel',
            },
            {
                'title': 'Leaning Concrete Electric Pole With Sagging Cables',
                'description': 'Concrete utility pole tilted roughly 20 degrees after heavy rain, leaving overhead service wires hanging low above pedestrian walkway.',
                'category': IssueCategory.BROKEN_ELECTRIC_POLE,
                'severity': IssueSeverity.CRITICAL,
                'status': IssueStatus.ASSIGNED,
                'dept': 'ELECTRICAL',
                'staff': 'civic_admin',
                'lat': 12.9784,
                'lng': 77.6408,
                'address': '100 Feet Road, Indiranagar, Bengaluru',
                'ward': 'Hoysala Nagar Ward',
                'reporter': 'rohan_patel',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.96,
                'action': 'De-energize feeder temporarily, cordon 10m safety perimeter, and deploy crane crew to replace pole.',
                'photo_kind': 'electric_pole',
                'days_ago': 1,
            },
            {
                'title': 'Overflowing Stormwater Drain Flooding Sidewalk',
                'description': 'Blocked roadside stormwater grate overflowing onto pedestrian sidewalk with foul stagnation near residential junction.',
                'category': IssueCategory.OVERFLOWING_DRAIN,
                'severity': IssueSeverity.HIGH,
                'status': IssueStatus.VERIFIED,
                'dept': 'DRAINAGE',
                'staff': None,
                'lat': 12.9352,
                'lng': 77.6245,
                'address': '80 Feet Road, Koramangala 4th Block, Bengaluru',
                'ward': 'Koramangala Ward',
                'reporter': 'rohan_patel',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.91,
                'action': 'Deploy suction jetting truck to clear silt and plastic blockage from culvert grate.',
                'photo_kind': 'drain',
                'days_ago': 2,
            },
            {
                'title': 'Uncollected Garbage Pile Next to Park Wall',
                'description': 'Overflowing municipal waste bin with multiple torn black garbage bags spilled across the curb attracting stray animals.',
                'category': IssueCategory.GARBAGE,
                'severity': IssueSeverity.MEDIUM,
                'status': IssueStatus.SUBMITTED,
                'dept': 'SANITATION',
                'staff': None,
                'lat': 12.9817,
                'lng': 77.6194,
                'address': 'Ulsoor Lake Perimeter Road, Bengaluru',
                'ward': 'Ulsoor Ward',
                'reporter': 'meera_iyer',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.89,
                'action': 'Dispatch compactor truck for immediate clearance and sanitize curb area.',
                'photo_kind': 'garbage',
                'days_ago': 1,
            },
            {
                'title': 'Major Potable Water Pipeline Leakage on Residency Rd',
                'description': 'Pressurized clean water leaking continuously from an underground valve chamber, flooding the left traffic lane.',
                'category': IssueCategory.WATER_LEAKAGE,
                'severity': IssueSeverity.HIGH,
                'status': IssueStatus.RESOLVED,
                'dept': 'WATER',
                'staff': 'officer_water',
                'lat': 12.9686,
                'lng': 77.6012,
                'address': 'Residency Road near Cash Pharmacy, Bengaluru',
                'ward': 'Shanthala Nagar Ward',
                'reporter': 'ananya_sharma',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.93,
                'action': 'Isolate zone valve, replace damaged flange gasket, and resurface excavated trench.',
                'photo_kind': 'water_leak',
                'proof_kind': 'repaired_road',
                'days_ago': 6,
            },
            {
                'title': 'Non-Functional Streetlight at Cubbon Park East Gate',
                'description': 'Corner LED streetlight pole completely dark after dusk, creating poor visibility at pedestrian zebra crossing.',
                'category': IssueCategory.STREETLIGHT_OUTAGE,
                'severity': IssueSeverity.LOW,
                'status': IssueStatus.SUBMITTED,
                'dept': 'ELECTRICAL',
                'staff': None,
                'lat': 12.9764,
                'lng': 77.5929,
                'address': 'Kasturba Road, Cubbon Park Gate, Bengaluru',
                'ward': 'Sampangi Rama Nagar',
                'reporter': 'meera_iyer',
                'ai_status': AiAnalysisStatus.AWAITING_AI,
                'confidence': None,
                'action': '',
                'photo_kind': 'streetlight',
                'days_ago': 0,
            },
            {
                'title': 'Cracked & Subsiding Asphalt Lane Near Lalbagh Gate',
                'description': 'Longitudinal road cracks and asphalt subsidence creating uneven surface for buses and cyclists.',
                'category': IssueCategory.DAMAGED_ROAD,
                'severity': IssueSeverity.MEDIUM,
                'status': IssueStatus.IN_PROGRESS,
                'dept': 'ROADS',
                'staff': 'inspector_roads',
                'lat': 12.9507,
                'lng': 77.5848,
                'address': 'Lalbagh West Gate Road, Bengaluru',
                'ward': 'Vishveshwara Puram',
                'reporter': 'ananya_sharma',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.87,
                'action': 'Mill damaged asphalt layer and relay compacted bitumen surface.',
                'photo_kind': 'damaged_road',
                'days_ago': 4,
            },
            {
                'title': 'Collapsed Culvert Drain in Electronic City Phase 1',
                'description': 'Distant outer-ring stormwater drain blockage (>14 km from central MG Road) included to verify 5 km radius filtering.',
                'category': IssueCategory.OVERFLOWING_DRAIN,
                'severity': IssueSeverity.MEDIUM,
                'status': IssueStatus.SUBMITTED,
                'dept': 'DRAINAGE',
                'staff': None,
                'lat': 12.8452,
                'lng': 77.6602,
                'address': 'Hosur Main Road, Electronic City Phase 1, Bengaluru',
                'ward': 'Electronic City',
                'reporter': 'rohan_patel',
                'ai_status': AiAnalysisStatus.ANALYZED,
                'confidence': 0.90,
                'action': 'Inspect culvert slab and clear debris downstream.',
                'photo_kind': 'drain',
                'days_ago': 2,
            },
        ]

        for spec in issues_spec:
            reporter_user = citizens[spec['reporter']]
            staff_obj = staff_map[spec['staff']] if spec['staff'] else None
            dept_obj = depts[spec['dept']]
            ai_analysis = {}
            if spec['ai_status'] == AiAnalysisStatus.ANALYZED:
                ai_analysis = {
                    'is_civic_issue': True,
                    'is_clear_image': True,
                    'issue_type': spec['category'],
                    'suggested_category': spec['category'],
                    'title': spec['title'],
                    'description': spec['description'],
                    'severity': spec['severity'],
                    'department': spec['dept'],
                    'department_name': dept_obj.name,
                    'recommended_action': spec['action'],
                    'confidence': spec['confidence'],
                    'model_name': 'gemini-2.5-flash',
                }

            issue = CivicIssue.objects.create(
                title=spec['title'],
                description=spec['description'],
                category=spec['category'],
                severity=spec['severity'],
                status=spec['status'],
                department=dept_obj,
                assigned_to=staff_obj,
                latitude=spec['lat'],
                longitude=spec['lng'],
                address_text=spec['address'],
                ward_or_area=spec['ward'],
                created_by=reporter_user,
                ai_status=spec['ai_status'],
                ai_analysis=ai_analysis,
                ai_confidence=spec['confidence'],
                recommended_action=spec['action'],
                resolution_notes=(
                    'Flange seal replaced, line pressure tested, and road trench resurfaced with hot-mix asphalt.'
                    if spec['status'] == IssueStatus.RESOLVED
                    else ''
                ),
                resolved_at=(now - timedelta(days=1)) if spec['status'] == IssueStatus.RESOLVED else None,
            )

            report = IssueReport.objects.create(
                issue=issue,
                reporter=reporter_user,
                title=spec['title'],
                description=spec['description'],
                category=spec['category'],
                severity=spec['severity'],
                latitude=spec['lat'],
                longitude=spec['lng'],
                address_text=spec['address'],
                is_primary=True,
                link_type=IssueReport.LinkType.PRIMARY,
                ai_status=spec['ai_status'],
                ai_analysis=ai_analysis,
            )

            photo_bytes = _render_demo_photo(spec['photo_kind'])
            vis_sig = compute_visual_signature(photo_bytes, semantic_text=spec['title'])
            img_obj = IssueImage(
                issue=issue,
                report=report,
                uploaded_by=reporter_user,
                image_type=IssueImage.ImageType.REPORT_PHOTO,
                mime_type='image/jpeg',
                file_size=len(photo_bytes),
                width=640,
                height=420,
                visual_signature=vis_sig,
                caption=spec['title'],
            )
            img_obj.image.save(f'{spec["photo_kind"]}_{issue.id}.jpg', ContentFile(photo_bytes), save=True)

            # Audit trail
            StatusHistory.objects.create(
                issue=issue,
                from_status='',
                to_status=IssueStatus.SUBMITTED,
                changed_by=reporter_user,
                actor_role=User.Role.CITIZEN,
                note='Initial citizen report submitted.'
                if spec['ai_status'] == AiAnalysisStatus.ANALYZED
                else 'Submitted via manual fallback (Awaiting AI Analysis).',
            )
            if spec['status'] in {IssueStatus.VERIFIED, IssueStatus.ASSIGNED, IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED}:
                StatusHistory.objects.create(
                    issue=issue,
                    from_status=IssueStatus.SUBMITTED,
                    to_status=IssueStatus.VERIFIED,
                    changed_by=staff_map['civic_admin'].user,
                    actor_role=User.Role.ADMIN,
                    note='Verified complaint location and severity from field imagery.',
                )
            if spec['status'] in {IssueStatus.ASSIGNED, IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED} and staff_obj:
                Assignment.objects.create(
                    issue=issue,
                    department=dept_obj,
                    staff=staff_obj,
                    assigned_by=staff_map['civic_admin'].user,
                    note=f'Routed to {dept_obj.name} field crew.',
                    is_active=True,
                )
                StatusHistory.objects.create(
                    issue=issue,
                    from_status=IssueStatus.VERIFIED,
                    to_status=IssueStatus.ASSIGNED,
                    changed_by=staff_map['civic_admin'].user,
                    actor_role=User.Role.ADMIN,
                    note=f'Assigned to {staff_obj.user.display_name}.',
                )
            if spec['status'] in {IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED} and staff_obj:
                StatusHistory.objects.create(
                    issue=issue,
                    from_status=IssueStatus.ASSIGNED,
                    to_status=IssueStatus.IN_PROGRESS,
                    changed_by=staff_obj.user,
                    actor_role=User.Role.STAFF,
                    note='Inspection team dispatched on-site; repair work underway.',
                )
            if spec['status'] == IssueStatus.RESOLVED and staff_obj:
                proof_bytes = _render_demo_photo(spec['proof_kind'])
                proof_obj = IssueImage(
                    issue=issue,
                    uploaded_by=staff_obj.user,
                    image_type=IssueImage.ImageType.PROOF_OF_RESOLUTION,
                    mime_type='image/jpeg',
                    file_size=len(proof_bytes),
                    width=640,
                    height=420,
                    caption='Repaired road surface after valve sealing',
                )
                proof_obj.image.save(f'proof_{issue.id}.jpg', ContentFile(proof_bytes), save=True)
                StatusHistory.objects.create(
                    issue=issue,
                    from_status=IssueStatus.IN_PROGRESS,
                    to_status=IssueStatus.RESOLVED,
                    changed_by=staff_obj.user,
                    actor_role=User.Role.STAFF,
                    note='Repair completed and verified with proof-of-resolution photo.',
                )

            # Seed duplicate group + community confirmations on Issue #1
            if spec.get('duplicate_from'):
                dup_user = citizens[spec['duplicate_from']]
                dup_group = DuplicateGroup.objects.create(
                    canonical_issue=issue,
                    similarity_summary='Matched within 35 m via pothole category, visual signature, and location text.',
                    merge_confidence=0.89,
                    member_count=2,
                )
                issue.duplicate_group = dup_group
                dup_report = IssueReport.objects.create(
                    issue=issue,
                    reporter=dup_user,
                    title='Large Asphalt Pothole Outside Church Street Metro',
                    description='Deep pothole filled with rainwater right near Church Street crossing.',
                    category=IssueCategory.POTHOLE,
                    severity=IssueSeverity.HIGH,
                    latitude=12.9754,
                    longitude=77.6043,
                    address_text='Church Street Crossing, Bengaluru',
                    is_primary=False,
                    link_type=IssueReport.LinkType.LINKED_DUPLICATE,
                    similarity_score=0.89,
                    similarity_breakdown={
                        'category_score': 1.0,
                        'visual_score': 0.86,
                        'text_score': 0.72,
                        'proximity_score': 1.0,
                    },
                    distance_meters=31.0,
                    ai_status=AiAnalysisStatus.ANALYZED,
                    ai_analysis=ai_analysis,
                )
                dup_bytes = _render_demo_photo('pothole_dup')
                dup_sig = compute_visual_signature(dup_bytes, semantic_text=dup_report.title)
                dup_img = IssueImage(
                    issue=issue,
                    report=dup_report,
                    uploaded_by=dup_user,
                    image_type=IssueImage.ImageType.REPORT_PHOTO,
                    mime_type='image/jpeg',
                    file_size=len(dup_bytes),
                    width=640,
                    height=420,
                    visual_signature=dup_sig,
                    caption=dup_report.title,
                )
                dup_img.image.save(f'pothole_dup_{issue.id}.jpg', ContentFile(dup_bytes), save=True)
                issue.report_count = 2

                # Add citizen confirmations
                for u in (citizens['meera_iyer'], citizens['rohan_patel']):
                    IssueConfirmation.objects.create(
                        issue=issue,
                        user=u,
                        confirmation_type=IssueConfirmation.ConfirmationType.STILL_EXISTS,
                        note='Passed by this morning; pothole is still hazardous.',
                    )
                issue.confirmation_still_exists_count = 2
                issue.save(update_fields=['duplicate_group', 'report_count', 'confirmation_still_exists_count'])

                StatusHistory.objects.create(
                    issue=issue,
                    from_status=issue.status,
                    to_status=issue.status,
                    changed_by=dup_user,
                    actor_role=User.Role.CITIZEN,
                    note=f'Citizen linked duplicate report #{dup_report.id} (31 m from canonical pin).',
                )

            # Backdate created_at slightly for realistic sorting
            CivicIssue.objects.filter(pk=issue.pk).update(created_at=now - timedelta(days=spec['days_ago']))

        self.stdout.write(
            self.style.SUCCESS(
                f'Successfully seeded {Department.objects.count()} departments, '
                f'{User.objects.count()} users, and {CivicIssue.objects.count()} civic issues.'
            )
        )

