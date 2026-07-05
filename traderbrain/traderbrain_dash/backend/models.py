"""
Typed models for API responses.

Used by the Flask app to serialize /api/tickers and related endpoints.
Extend these when adding reflexivity scores, gamma walls, or other Teixiptla metrics.
"""

from dataclasses import dataclass, asdict
from typing import Any, Dict, List, Literal, Optional

# Teixiptla Hangar states; mirror state_engine.TeixiptlaState.
TeixiptlaState = Literal[
    "rupture",
    "imminent_rupture",
    "pressure_building",
    "range_bound",
    "cooldown",
    "no_data",
]


@dataclass
class TickerStateDTO:
    """Per-ticker state and metrics for JSON API."""

    symbol: str
    label: str
    state: TeixiptlaState
    spot: Optional[float]
    iv: Optional[float]
    hv: Optional[float]
    iv_rank: Optional[float]
    iv_percentile: Optional[float]
    put_wall: Optional[float]
    call_wall: Optional[float]
    meta: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class TickerUniverseResponse:
    """Response shape for GET /api/tickers."""

    universe_name: str
    updated_at: str
    tickers: List[TickerStateDTO]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "universe_name": self.universe_name,
            "updated_at": self.updated_at,
            "tickers": [t.to_dict() for t in self.tickers],
        }
