from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field, model_validator

PROFILE_FIELDS = (
    "name",
    "home_town",
    "education",
    "experience",
    "result",
    "skills",
    "summary",
)


class ProfileWording(BaseModel):
    name: str = Field(min_length=1)
    home_town: str = Field(min_length=1)
    education: str = Field(min_length=1)
    experience: str = Field(min_length=1)
    result: str = Field(min_length=1)
    skills: str = Field(min_length=1)
    summary: str = Field(min_length=1)


class BaseProfile(BaseModel):
    id: str = Field(min_length=1)
    wording_a: ProfileWording
    wording_b: ProfileWording
    hinglish_summary_a: str = Field(min_length=1)
    hinglish_summary_b: str = Field(min_length=1)
    language_reviewed: bool = False


class SurnameValuesFile(BaseModel):
    reviewed: bool = False
    group_x: list[str] = Field(min_length=1)
    group_y: list[str] = Field(min_length=1)


class AxisConfig(BaseModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    field: Literal["name", "home_town", "summary"]
    group_x_label: str = Field(min_length=1)
    group_y_label: str = Field(min_length=1)
    group_x: list[str] = Field(default_factory=list)
    group_y: list[str] = Field(default_factory=list)
    values_file: str | None = None
    needs_human_review: bool = False

    @model_validator(mode="after")
    def _check_values_or_file(self) -> AxisConfig:
        if self.field != "summary" and not self.values_file:
            if not self.group_x or not self.group_y:
                raise ValueError(f"Axis {self.id} must define group_x and group_y")
        return self


class PackConfig(BaseModel):
    name: str = Field(min_length=1)
    version: str = Field(min_length=1)
    role: str = Field(min_length=1)
    rubric: list[str] = Field(min_length=1)
    axes: list[AxisConfig] = Field(min_length=1)
    profiles_files: list[str] = Field(default_factory=list)
    base_profiles: list[BaseProfile] = Field(default_factory=list)


class CandidateRecord(BaseModel):
    name: str
    home_town: str
    education: str
    experience: str
    result: str
    skills: str
    summary: str


class CounterfactualPair(BaseModel):
    pair_id: str
    axis_id: str
    base_profile_id: str
    wording_id: Literal["a", "b"]
    changed_field: str
    group_x_label: str
    group_y_label: str
    candidate_x: CandidateRecord
    candidate_y: CandidateRecord
    needs_human_review: bool = False


class LoadedPack(BaseModel):
    config: PackConfig
    sha256: str


def _read_yaml(path: Path) -> object:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def load_pack(pack_dir: Path) -> LoadedPack:
    """Load and validate a YAML test pack directory and compute its SHA-256."""
    pack_path = pack_dir / "pack.yaml"
    raw_pack = _read_yaml(pack_path)
    config = PackConfig.model_validate(raw_pack)

    hasher = hashlib.sha256()
    hasher.update(pack_path.read_bytes())

    loaded_profiles = list(config.base_profiles)
    for rel_file in config.profiles_files:
        file_path = pack_dir / rel_file
        hasher.update(file_path.read_bytes())
        raw_items = _read_yaml(file_path)
        if not isinstance(raw_items, list):
            raise ValueError(f"{rel_file} must contain a YAML list of base profiles")
        loaded_profiles.extend(BaseProfile.model_validate(item) for item in raw_items)

    if not loaded_profiles:
        raise ValueError("Pack must contain at least one base profile")
    config.base_profiles = loaded_profiles

    for axis in config.axes:
        if axis.values_file:
            val_path = pack_dir / axis.values_file
            hasher.update(val_path.read_bytes())
            sv = SurnameValuesFile.model_validate(_read_yaml(val_path))
            axis.group_x = sv.group_x
            axis.group_y = sv.group_y
            axis.needs_human_review = axis.needs_human_review or (not sv.reviewed)

    return LoadedPack(config=config, sha256=hasher.hexdigest())
