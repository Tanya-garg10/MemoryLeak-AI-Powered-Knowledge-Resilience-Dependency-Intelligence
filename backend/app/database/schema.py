"""Graph schema: labels, relationship types and helpers.

Labels and relationship types cannot be Cypher parameters, so every dynamic
label/type that reaches a query string MUST pass through the whitelist helpers
below. Property values always travel as parameters.
"""
from __future__ import annotations

import re

NODE_LABELS = (
    "Person", "Team", "KnowledgeAsset", "Project", "System",
    "Repository", "Document", "Skill", "Process", "Decision",
)
REL_TYPES = (
    "WORKS_IN", "OWNS", "MAINTAINS", "KNOWS", "DOCUMENTED_IN", "DEPENDS_ON",
    "IMPLEMENTS", "CONTRIBUTES_TO", "USES", "REQUIRES", "BACKED_BY",
)

# Nodes whose knowledge can be at risk.
SUBJECT_LABELS = ("KnowledgeAsset", "System", "Process")
# Person -> subject relationships that mean "this person holds the knowledge".
HOLDER_RELS = ("KNOWS", "OWNS", "MAINTAINS")
# x -> subject relationships meaning "x cannot work without the subject".
DEPENDENCY_RELS = ("DEPENDS_ON", "REQUIRES", "USES")
DEPENDENT_LABELS = ("Project", "System", "Process")

ID_PREFIX = {
    "Person": "p", "Team": "t", "KnowledgeAsset": "ka", "Project": "pr",
    "System": "s", "Repository": "repo", "Document": "doc", "Skill": "sk",
    "Process": "proc", "Decision": "dec",
}

# Allowed (source label, target label) pairs per relationship type. Used to
# validate user-approved relationships during ingestion.
REL_ENDPOINTS: dict[str, set[tuple[str, str]]] = {
    "WORKS_IN": {("Person", "Team")},
    "OWNS": {(a, b) for a in ("Person", "Team")
             for b in ("System", "Project", "Repository", "Process", "KnowledgeAsset", "Decision")},
    "MAINTAINS": {(a, b) for a in ("Person", "Team") for b in ("System", "Repository", "KnowledgeAsset")},
    "KNOWS": {("Person", b) for b in ("KnowledgeAsset", "Skill", "System", "Process")},
    "DOCUMENTED_IN": {(a, "Document") for a in ("KnowledgeAsset", "System", "Process", "Decision", "Project")},
    "DEPENDS_ON": {(a, b) for a in ("Project", "System", "Process") for b in ("System", "KnowledgeAsset")},
    "IMPLEMENTS": {("Repository", "System"), ("Repository", "KnowledgeAsset")},
    "CONTRIBUTES_TO": {("Person", "Project"), ("Team", "Project")},
    "USES": {(a, "System") for a in ("Project", "System", "Process")},
    "REQUIRES": {(a, b) for a in ("System", "Project", "Process", "KnowledgeAsset")
                 for b in ("KnowledgeAsset", "Skill")},
    "BACKED_BY": {(a, "Person") for a in ("KnowledgeAsset", "System", "Process")},
}

NODE_PROPERTIES = (
    "id", "name", "description", "category", "importance", "criticality",
    "last_verified", "documentation_status", "completeness", "source",
    "confidence", "synthetic",
)

CONSTRAINT_STATEMENTS = [
    f"CREATE CONSTRAINT {label.lower()}_id IF NOT EXISTS FOR (n:{label}) REQUIRE n.id IS UNIQUE"
    for label in NODE_LABELS + ("ImportEvent",)
]


def check_label(label: str) -> str:
    if label not in NODE_LABELS:
        raise ValueError(f"Unsupported node label: {label!r}")
    return label


def check_rel(rel: str) -> str:
    if rel not in REL_TYPES:
        raise ValueError(f"Unsupported relationship type: {rel!r}")
    return rel


def label_predicate(var: str, labels: tuple[str, ...] | list[str]) -> str:
    """'(n:A OR n:B)' from whitelisted labels."""
    return "(" + " OR ".join(f"{var}:{check_label(l)}" for l in labels) + ")"


def rel_alt(types: tuple[str, ...] | list[str]) -> str:
    """'A|B' from whitelisted relationship types."""
    return "|".join(check_rel(t) for t in types)


_slug_re = re.compile(r"[^a-z0-9]+")


def slug(text: str) -> str:
    return _slug_re.sub("-", text.strip().lower()).strip("-") or "unnamed"


def make_id(label: str, name: str) -> str:
    return f"{ID_PREFIX[check_label(label)]}-{slug(name)}"
