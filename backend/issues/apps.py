from django.apps import AppConfig
from django.conf import settings


def _watch_env_files(sender, **kwargs):
    for env_dir in (settings.BASE_DIR, settings.PROJECT_ROOT):
        if env_dir.exists():
            sender.watch_dir(env_dir, '*.env')


class IssuesConfig(AppConfig):
    name = 'issues'

    def ready(self):
        from django.utils.autoreload import autoreload_started
        autoreload_started.connect(_watch_env_files)
