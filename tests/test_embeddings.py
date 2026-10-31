import sys
import types
import tempfile
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pytest
from PIL import Image

import embeddings as emb


# --- detect_backend ---

def test_detect_backend_returns_histogram_when_no_clip(monkeypatch):
    monkeypatch.setitem(sys.modules, "open_clip", None)
    monkeypatch.setitem(sys.modules, "transformers", None)
    import importlib
    importlib.reload(emb)
    assert emb.detect_backend() == "histogram"


# --- embed_images (histogram) ---

@pytest.fixture
def small_images(tmp_path):
    paths = []
    for i in range(3):
        img = Image.fromarray(
            np.random.randint(0, 255, (32, 32, 3), dtype=np.uint8)
        )
        p = tmp_path / f"img_{i}.png"
        img.save(p)
        paths.append(str(p))
    return paths


def test_histogram_embed_shape(small_images):
    embeddings = emb.embed_images(small_images, backend="histogram")
    assert embeddings.shape == (3, 192)


def test_histogram_embed_unit_norm(small_images):
    embeddings = emb.embed_images(small_images, backend="histogram")
    norms = np.linalg.norm(embeddings, axis=1)
    np.testing.assert_allclose(norms, 1.0, atol=1e-6)


# --- auto_cluster ---

def test_auto_cluster_returns_label_per_image(small_images):
    embeddings = emb.embed_images(small_images, backend="histogram")
    labels = emb.auto_cluster(embeddings)
    assert len(labels) == len(small_images)
    assert all(isinstance(l, (int, np.integer)) for l in labels)


def test_auto_cluster_empty_input():
    labels = emb.auto_cluster(np.empty((0, 192)))
    assert labels == []


# --- k_scale ---

def _make_embeddings(n: int, dims: int = 192) -> np.ndarray:
    rng = np.random.default_rng(42)
    return rng.standard_normal((n, dims)).astype(np.float32)


def test_k_scale_low_gives_fewer_clusters_than_default():
    embeddings = _make_embeddings(50)
    default_labels = emb.auto_cluster(embeddings)
    low_labels = emb.auto_cluster(embeddings, k_scale=0.5)
    assert len(set(low_labels)) <= len(set(default_labels))


def test_k_scale_high_gives_more_clusters_than_default():
    embeddings = _make_embeddings(50)
    default_labels = emb.auto_cluster(embeddings)
    high_labels = emb.auto_cluster(embeddings, k_scale=2.0)
    assert len(set(high_labels)) >= len(set(default_labels))


# --- partition_cached ---

def _blob(values) -> bytes:
    return np.array(values, dtype=np.float32).tobytes()


def test_partition_cached_splits_cached_uncached_and_mismatched_backend():
    rows = [
        ("a", "/a.png", _blob([1, 0]), "histogram"),   # cached
        ("b", "/b.png", None, None),                    # no embedding
        ("c", "/c.png", _blob([0, 1]), "open_clip"),    # backend mismatch
    ]
    cached, need = emb.partition_cached(rows, "histogram")
    assert list(cached) == ["a"]
    np.testing.assert_array_equal(cached["a"], np.array([1, 0], dtype=np.float32))
    assert need == [("b", "/b.png"), ("c", "/c.png")]


def test_partition_cached_empty():
    assert emb.partition_cached([], "histogram") == ({}, [])


# --- ensure_embeddings ---

def test_ensure_embeddings_computes_only_missing_rows():
    rows = [
        ("a", "/a.png", _blob([1, 0]), "histogram"),
        ("b", "/b.png", None, None),
        ("c", "/c.png", _blob([0, 1]), "open_clip"),
    ]
    fake = np.array([[0.5, 0.5], [0.25, 0.75]], dtype=np.float32)
    with patch("embeddings.embed_images", return_value=fake) as mock_embed:
        all_emb, new = emb.ensure_embeddings(rows, "histogram")
    mock_embed.assert_called_once_with(["/b.png", "/c.png"], backend="histogram")
    assert set(all_emb) == {"a", "b", "c"}
    assert set(new) == {"b", "c"}
    np.testing.assert_array_equal(new["b"], fake[0])
    np.testing.assert_array_equal(all_emb["c"], fake[1])
    np.testing.assert_array_equal(all_emb["a"], np.array([1, 0], dtype=np.float32))


def test_ensure_embeddings_all_cached_does_not_embed():
    rows = [("a", "/a.png", _blob([1, 0]), "histogram")]
    with patch("embeddings.embed_images") as mock_embed:
        all_emb, new = emb.ensure_embeddings(rows, "histogram")
    mock_embed.assert_not_called()
    assert set(all_emb) == {"a"}
    assert new == {}


# --- build_clusters ---

def _rec(uuid, root, gen, created, orphan=False, parent=None):
    return {
        "uuid": uuid, "root_uuid": root, "generation": gen, "parent_uuid": parent,
        "filename": uuid + ".png", "orphan": orphan, "created_at": created,
        "embedding": np.zeros(2, dtype=np.float32),
    }


def _ids(cluster):
    return [r["uuid"] for r in cluster]


def test_build_clusters_groups_by_label_and_drops_embedding():
    records = [_rec("a", "r1", 0, 1), _rec("b", "r2", 0, 2), _rec("c", "r3", 0, 3)]
    with patch.object(emb, "auto_cluster", return_value=[0, 1, 0]) as ac:
        result = emb.build_clusters(records, k_scale=2.0)
    assert ac.call_args.kwargs["k_scale"] == 2.0
    assert ac.call_args.args[0].shape == (3, 2)
    assert set(result) == {"0", "1"}
    assert sorted(_ids(result["0"])) == ["a", "c"]
    assert _ids(result["1"]) == ["b"]
    assert all("embedding" not in r for c in result.values() for r in c)


def test_build_clusters_orphans_last_sorted_by_created_at():
    records = [
        _rec("o2", "x", 0, 20, orphan=True),
        _rec("chain", "zzz", 0, 99),
        _rec("o1", "y", 0, 10, orphan=True),
    ]
    with patch.object(emb, "auto_cluster", return_value=[0, 0, 0]):
        result = emb.build_clusters(records, k_scale=1.0)
    assert _ids(result["0"]) == ["chain", "o1", "o2"]


def test_build_clusters_chain_ordered_by_root_generation_date():
    records = [
        _rec("b1", "rb", 1, 5),
        _rec("a2", "ra", 1, 9),
        _rec("a1", "ra", 1, 3),
        _rec("a0", "ra", 0, 50),
        _rec("b0", "rb", 0, 1),
    ]
    with patch.object(emb, "auto_cluster", return_value=[0] * 5):
        result = emb.build_clusters(records, k_scale=1.0)
    assert _ids(result["0"]) == ["a0", "a1", "a2", "b0", "b1"]


def test_build_clusters_empty():
    with patch.object(emb, "auto_cluster", return_value=[]):
        assert emb.build_clusters([], k_scale=1.0) == {}


# --- match_orphans ---

def _orec(uuid, created_at, vec, orphan=True):
    return dict(uuid=uuid, root_uuid=uuid if orphan else "chain",
                created_at=created_at, embedding=np.array(vec, dtype=np.float32),
                orphan=orphan)


def test_match_orphans_excludes_below_threshold():
    records = [_orec("a", 1, [1, 0]), _orec("b", 2, [0, 1])]
    assert emb.match_orphans(records, threshold=0.5) == {}


def test_match_orphans_only_earlier_candidates():
    records = [_orec("a", 1, [1, 0]), _orec("b", 2, [1, 0])]
    result = emb.match_orphans(records, threshold=0.3)
    assert list(result) == ["b"]
    assert [m["uuid"] for m in result["b"]] == ["a"]
    assert result["b"][0]["score"] == pytest.approx(1.0)


def test_match_orphans_caps_at_three_sorted_desc():
    records = [_orec("c" + str(i), i, [1, 0.1 * i], orphan=False) for i in range(1, 6)]
    records.append(_orec("o", 10, [1, 0]))
    matches = emb.match_orphans(records, threshold=0.0)["o"]
    assert len(matches) == 3
    assert [m["uuid"] for m in matches] == ["c1", "c2", "c3"]


def test_match_orphans_no_candidates_and_no_orphans():
    assert emb.match_orphans([_orec("a", 1, [1, 0])], threshold=0.0) == {}
    assert emb.match_orphans([_orec("a", 1, [1, 0], orphan=False)], threshold=0.0) == {}
    assert emb.match_orphans([], threshold=0.0) == {}
