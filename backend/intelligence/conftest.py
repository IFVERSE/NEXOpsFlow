import sys
from pathlib import Path

# Several service tests import search_service as a top-level module.
sys.path.insert(0, str(Path(__file__).parent))
