"""app/db.py: expanding bind parameters (needs the real SQLAlchemy)."""
import importlib.util
import unittest

HAS_SQLALCHEMY = importlib.util.find_spec("sqlalchemy") is not None and hasattr(__import__("sqlalchemy"), "__version__")


@unittest.skipUnless(HAS_SQLALCHEMY, "SQLAlchemy is not installed")
class BuildStatementTests(unittest.TestCase):
    def test_named_parameters_become_expanding(self):
        from app.db import build_statement

        statement = build_statement("DELETE FROM t WHERE type IN :types AND x = :x", expanding=("types",))

        self.assertTrue(statement._bindparams["types"].expanding)
        self.assertFalse(statement._bindparams["x"].expanding)

    def test_plain_statement_is_unchanged_without_expanding(self):
        from app.db import build_statement

        statement = build_statement("SELECT :x")

        self.assertFalse(statement._bindparams["x"].expanding)


if __name__ == "__main__":
    unittest.main()
