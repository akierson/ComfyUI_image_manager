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
