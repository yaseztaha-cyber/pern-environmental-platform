"""pern-ai benchmark package."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# pern-ai must be importable for the served-engine adapter
_pern_ai = ROOT / "pern-ai"
if str(_pern_ai) not in sys.path:
    sys.path.insert(0, str(_pern_ai))
