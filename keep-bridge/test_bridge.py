"""Bridge tests: a fake Keep plus the Firestore emulator.

    firebase emulators:start --only auth,firestore --project demo-supermarkit
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 python -m unittest test_bridge -v
"""
import os
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

os.environ.setdefault("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")

from bridge import FirestoreSink, KeepItem, State, firestore_client, run_once  # noqa: E402

PROJECT = "demo-supermarkit"


class FakeKeep:
    def __init__(self, texts):
        self.items = [KeepItem(f"k{i}", t) for i, t in enumerate(texts)]
        self.fail_marking = False

    def pending(self):
        return list(self.items)

    def mark_imported(self, ids):
        if self.fail_marking:
            raise RuntimeError("Keep sync failed")
        self.items = [i for i in self.items if i.id not in set(ids)]


class BridgeTest(unittest.TestCase):
    def setUp(self):
        host = os.environ["FIRESTORE_EMULATOR_HOST"]
        req = urllib.request.Request(
            f"http://{host}/emulator/v1/projects/{PROJECT}/databases/(default)/documents", method="DELETE")
        for attempt in range(5):  # the emulator sometimes answers 499 while busy
            try:
                urllib.request.urlopen(req, timeout=10).read()
                break
            except urllib.error.HTTPError:
                if attempt == 4:
                    raise
                time.sleep(0.5)
        self.db = firestore_client({"project_id": PROJECT})
        self.db.collection("lists").document("L1").set({
            "name": "Home", "ownerEmail": "dana@example.com",
            "memberEmails": ["dana@example.com", "omer@example.com"],
        })
        self.sink = FirestoreSink(self.db, "Dana@Example.com")
        self.tmp = Path(tempfile.mkdtemp())

    def inbox(self):
        docs = self.db.collection("lists").document("L1").collection("inbox").stream()
        return {d.id: d.to_dict()["text"] for d in docs}

    def test_without_a_voice_list_keep_is_left_alone(self):
        keep = FakeKeep(["milk"])
        self.assertEqual([], run_once(keep, self.sink, State(None)))
        self.assertEqual(1, len(keep.items))
        self.assertEqual({}, self.inbox())

    def test_moves_items_into_the_chosen_list(self):
        self.db.collection("voiceSettings").document("dana@example.com").set({"listId": "L1"})
        keep = FakeKeep(["2 milk", "עגבניות", "1.5 kg apples"])
        moved = run_once(keep, self.sink, State(self.tmp / "state.json"))
        self.assertEqual(["2 milk", "עגבניות", "1.5 kg apples"], moved)
        self.assertEqual({"keep_k0": "2 milk", "keep_k1": "עגבניות", "keep_k2": "1.5 kg apples"}, self.inbox())
        self.assertEqual([], keep.items, "imported items are removed from Keep")
        doc = self.db.collection("lists").document("L1").collection("inbox").document("keep_k0").get().to_dict()
        self.assertEqual("google_home", doc["source"])
        self.assertEqual([], run_once(keep, self.sink, State(self.tmp / "state.json")))

    def test_failed_keep_update_never_duplicates(self):
        self.db.collection("voiceSettings").document("dana@example.com").set({"listId": "L1"})
        keep = FakeKeep(["bread"])
        keep.fail_marking = True
        state = State(self.tmp / "state.json")
        with self.assertRaises(RuntimeError):
            run_once(keep, self.sink, state)
        # The app consumes the entry meanwhile.
        self.db.collection("lists").document("L1").collection("inbox").document("keep_k0").delete()
        keep.fail_marking = False
        self.assertEqual([], run_once(keep, self.sink, State(self.tmp / "state.json")))
        self.assertEqual({}, self.inbox())
        self.assertEqual([], keep.items, "still cleaned up in Keep")

    def test_list_the_user_is_not_in_is_skipped(self):
        self.db.collection("voiceSettings").document("eve@example.com").set({"listId": "L1"})
        keep = FakeKeep(["eggs"])
        self.assertEqual([], run_once(keep, FirestoreSink(self.db, "eve@example.com"), State(None)))
        self.assertEqual(1, len(keep.items))

    def test_deleted_list_is_skipped(self):
        self.db.collection("voiceSettings").document("dana@example.com").set({"listId": "gone"})
        keep = FakeKeep(["eggs"])
        self.assertEqual([], run_once(keep, self.sink, State(None)))
        self.assertEqual(1, len(keep.items))


if __name__ == "__main__":
    unittest.main()
