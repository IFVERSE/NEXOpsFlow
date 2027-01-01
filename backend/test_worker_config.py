import pytest

from worker_config import DatabaseConfigurationError, database_url


VALID_URI = (
    "postgresql://worker_user:encoded%40password@"
    "aws-1-example.pooler.supabase.com:5432/postgres?sslmode=require"
)


def test_prefers_canonical_nexops_database_url():
    assert database_url({
        "NEXOPS_DATABASE_URL": VALID_URI,
        "DATABASE_URL": "not-a-postgres-uri",
    }) == VALID_URI


def test_accepts_legacy_database_url_for_existing_deployments():
    assert database_url({"DATABASE_URL": VALID_URI}) == VALID_URI


@pytest.mark.parametrize("wrapped", [
    f"NEXOPS_DATABASE_URL={VALID_URI}",
    f'NEXOPS_DATABASE_URL="{VALID_URI}"',
    f"NEXOPS_DATABASE_URL='{VALID_URI}'",
])
def test_strips_accidentally_copied_environment_assignment(wrapped):
    assert database_url({"NEXOPS_DATABASE_URL": wrapped}) == VALID_URI


def test_missing_database_url_has_actionable_message():
    with pytest.raises(RuntimeError, match="NEXOPS_DATABASE_URL"):
        database_url({})


def test_missing_password_fails_without_echoing_uri():
    secretless = "postgresql://worker_user@db.example.com:5432/postgres?sslmode=require"
    with pytest.raises(RuntimeError, match="no password") as error:
        database_url({"NEXOPS_DATABASE_URL": secretless})
    assert "db.example.com" not in str(error.value)
    assert "worker_user" not in str(error.value)


def test_rejects_non_postgresql_scheme():
    with pytest.raises(RuntimeError, match="postgres://"):
        database_url({"NEXOPS_DATABASE_URL": "https://example.com"})


def test_rejects_uri_without_required_tls():
    uri = "postgresql://worker_user:password@db.example.com:5432/postgres"
    with pytest.raises(RuntimeError, match="sslmode=require"):
        database_url({"NEXOPS_DATABASE_URL": uri})


def test_rejects_uri_without_database_name():
    uri = "postgresql://worker_user:password@db.example.com:5432/?sslmode=require"
    with pytest.raises(RuntimeError, match="database name"):
        database_url({"NEXOPS_DATABASE_URL": uri})


def test_rejects_malformed_port():
    uri = "postgresql://worker_user:password@db.example.com:not-a-port/postgres?sslmode=require"
    with pytest.raises(RuntimeError, match="malformed"):
        database_url({"NEXOPS_DATABASE_URL": uri})


def test_configuration_failures_have_safe_diagnostic_type_without_uri():
    uri = "postgresql://private_user:secret-password@db.example.com:5432/postgres"
    with pytest.raises(DatabaseConfigurationError) as error:
        database_url({"NEXOPS_DATABASE_URL": uri})
    assert "sslmode=require" in str(error.value)
    assert "secret-password" not in str(error.value)
    assert "db.example.com" not in str(error.value)
