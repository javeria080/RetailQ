"""
Regression test for "blocking ML work runs on FastAPI's event loop".

Every route that runs Prophet / XGBoost / KMeans / IsolationForest / FAISS /
embeddings / the OpenAI call must be a plain `def` (Starlette runs those in
its worker threadpool). An `async def` handler would execute that blocking
work directly on the event loop and freeze the whole service - including
/health - until it finished.

This is a static (AST) check, so it needs neither FastAPI nor a database.
"""
import ast
import unittest
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1] / "app" / "api" / "v1"

# Cheap, non-blocking handlers that are allowed to stay async.
ALLOWED_ASYNC_FILES = {"health.py"}


def _route_handlers(tree):
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for decorator in node.decorator_list:
                target = decorator.func if isinstance(decorator, ast.Call) else decorator
                if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == "router":
                    yield node


class RoutesDoNotBlockTests(unittest.TestCase):
    def test_ml_route_handlers_are_plain_def(self):
        offenders = []
        checked = 0
        for path in sorted(API_DIR.glob("*.py")):
            if path.name in ALLOWED_ASYNC_FILES:
                continue
            for handler in _route_handlers(ast.parse(path.read_text())):
                checked += 1
                if isinstance(handler, ast.AsyncFunctionDef):
                    offenders.append(f"{path.name}:{handler.name}")

        self.assertGreater(checked, 0, "no route handlers found - the check itself is broken")
        self.assertEqual(offenders, [], f"async handlers would block the event loop: {offenders}")


if __name__ == "__main__":
    unittest.main()
