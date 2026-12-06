"""
Optional PostGIS extension and GiST geography index migration.
Runs on PostgreSQL when PostGIS is enabled; safely no-ops on SQLite local dev.
"""

from django.db import migrations


def create_postgis_index(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute('CREATE EXTENSION IF NOT EXISTS postgis;')
        cursor.execute(
            """
            CREATE INDEX IF NOT EXISTS issues_civicissue_geog_gist_idx
            ON issues_civicissue
            USING GIST (
                (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography)
            );
            """
        )


def drop_postgis_index(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute('DROP INDEX IF EXISTS issues_civicissue_geog_gist_idx;')


class Migration(migrations.Migration):
    dependencies = [
        ('issues', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(create_postgis_index, reverse_code=drop_postgis_index),
    ]

