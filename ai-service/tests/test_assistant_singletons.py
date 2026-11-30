"""
The assistant's lazy singletons are now reached from the worker threadpool,
so two simultaneous first requests must not each build the (slow) embedding
index / LLM client.
"""
import threading
import time
import unittest
from unittest.mock import patch

from app.assistant import llm, vectorstore


def _run_in_threads(target, count=8):
    results, errors = [], []

    def worker():
        try:
            results.append(target())
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(count)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results, errors


class IntentRouterSingletonTests(unittest.TestCase):
    def setUp(self):
        self._saved = vectorstore.IntentRouter._instance
        vectorstore.IntentRouter._instance = None

    def tearDown(self):
        vectorstore.IntentRouter._instance = self._saved

    def test_concurrent_first_calls_build_one_instance(self):
        built = []

        def slow_init(self_):
            built.append(1)
            time.sleep(0.05)
            self_.store = None

        with patch.object(vectorstore.IntentRouter, "__init__", slow_init):
            results, errors = _run_in_threads(vectorstore.IntentRouter.instance)

        self.assertEqual(errors, [])
        self.assertEqual(len(built), 1)
        self.assertEqual(len({id(r) for r in results}), 1)


class ResponderSingletonTests(unittest.TestCase):
    def setUp(self):
        self._saved = llm._responder
        llm._responder = None

    def tearDown(self):
        llm._responder = self._saved

    def test_concurrent_first_calls_build_one_responder(self):
        built = []

        class SlowResponder:
            def __init__(self):
                built.append(1)
                time.sleep(0.05)

        with patch.object(llm, "LlmResponder", SlowResponder):
            results, errors = _run_in_threads(llm.get_responder)

        self.assertEqual(errors, [])
        self.assertEqual(len(built), 1)
        self.assertEqual(len({id(r) for r in results}), 1)


class InsightRetrieverRefreshTests(unittest.TestCase):
    def test_concurrent_refreshes_load_the_documents_once(self):
        retriever = vectorstore.InsightRetriever()
        loads = []

        def slow_load():
            loads.append(1)
            time.sleep(0.05)
            return [{"text": "insight", "metadata": {"source": "business_insights"}}]

        with patch.object(retriever, "_load_documents", slow_load), patch.object(vectorstore, "EMBEDDINGS_AVAILABLE", False):
            _, errors = _run_in_threads(retriever._ensure_fresh)

        self.assertEqual(errors, [])
        self.assertEqual(len(loads), 1)
        self.assertEqual(retriever.retrieve("anything"), ["insight"])


if __name__ == "__main__":
    unittest.main()
