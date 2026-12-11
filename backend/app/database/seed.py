"""Deterministic, synthetic demo dataset: Northstar Labs (fictional).

Every node and relationship carries synthetic=True / source='synthetic-seed'.
Running the seed repeatedly never creates duplicates (MERGE on stable ids).
"""
from __future__ import annotations

from typing import Any

from .relate_client import RelateClient
from .writes import record_event, upsert_node, upsert_rel

SRC = "synthetic-seed"

# (id, label, name, description, category, importance, criticality, last_verified)
NODES: list[tuple[Any, ...]] = [
    # Teams
    ("t-payments", "Team", "Payments", "Owns money movement and billing.", "Engineering", 5, None, "2026-09-01"),
    ("t-platform", "Team", "Platform", "Infrastructure, identity and delivery.", "Engineering", 5, None, "2026-09-01"),
    ("t-data", "Team", "Data & ML", "Data pipelines and machine learning.", "Engineering", 4, None, "2026-09-01"),
    ("t-growth", "Team", "Growth & Mobile", "Product growth and the mobile app.", "Product", 3, None, "2026-09-01"),
    # People
    ("p-alex", "Person", "Alex Rivera", "Staff engineer, long-time owner of billing.", "Staff Engineer", 5, None, "2026-08-20"),
    ("p-sofia", "Person", "Sofia Alvarez", "Payments engineer.", "Software Engineer", 3, None, "2026-08-20"),
    ("p-priya", "Person", "Priya Nair", "Site reliability engineer.", "SRE", 4, None, "2026-08-20"),
    ("p-jonas", "Person", "Jonas Weber", "Security and identity engineer.", "Security Engineer", 4, None, "2026-08-20"),
    ("p-marcus", "Person", "Marcus Chen", "Data engineering lead.", "Data Engineering Lead", 4, None, "2026-08-20"),
    ("p-omar", "Person", "Omar Haddad", "Machine learning engineer.", "ML Engineer", 3, None, "2026-08-20"),
    ("p-lena", "Person", "Lena Kowalski", "Mobile lead.", "Mobile Lead", 4, None, "2026-08-20"),
    ("p-tara", "Person", "Tara Okafor", "Product manager for growth and checkout.", "Product Manager", 3, None, "2026-08-20"),
    # Systems (critical)
    ("s-gateway", "System", "Payment Gateway API", "Routes card and wallet payments to processors.", "Payments", 5, 5, "2026-07-12"),
    ("s-billing", "System", "Billing Engine", "Generates invoices, handles proration and reconciliation.", "Payments", 5, 5, "2026-03-14"),
    ("s-auth", "System", "Auth Service", "Identity, tokens and single sign-on.", "Platform", 5, 5, "2026-08-02"),
    ("s-pipeline", "System", "Data Pipeline", "Batch ETL feeding the analytics warehouse.", "Data", 4, 4, "2026-05-30"),
    ("s-deploy", "System", "CI/CD Pipeline", "Build, test and deployment automation.", "Platform", 4, 4, "2026-08-25"),
    # Projects
    ("pr-checkout", "Project", "Checkout Revamp", "New one-page checkout.", "Product", 4, None, "2026-08-10"),
    ("pr-subscriptions", "Project", "Subscription Billing v2", "Usage-based subscription plans.", "Product", 5, None, "2026-08-10"),
    ("pr-sso", "Project", "Enterprise SSO", "SAML/OIDC for enterprise customers.", "Product", 4, None, "2026-08-10"),
    ("pr-warehouse", "Project", "Analytics Warehouse Migration", "Move reporting to a columnar warehouse.", "Data", 4, None, "2026-08-10"),
    ("pr-mobile", "Project", "Mobile App 3.0", "Rebuilt mobile application.", "Product", 4, None, "2026-08-10"),
    ("pr-fraud", "Project", "Fraud Scoring", "Real-time fraud scoring on payments.", "Data", 5, None, "2026-08-10"),
    # Knowledge assets: (id, name, description, category, importance, criticality, verified)
    ("ka-payment-routing", "KnowledgeAsset", "Payment Routing Rules", "Which processor handles which card/region, and why.", "Payments", 5, 5, "2026-02-11"),
    ("ka-billing-reconcile", "KnowledgeAsset", "Billing Reconciliation Logic", "How invoices are reconciled against processor settlements.", "Payments", 5, 5, "2026-03-14"),
    ("ka-invoice-tax", "KnowledgeAsset", "Invoice Tax Calculation", "Regional tax rules applied to invoices.", "Payments", 4, 4, "2026-07-01"),
    ("ka-auth-keys", "KnowledgeAsset", "Token Signing Key Rotation", "Procedure for rotating JWT signing keys without downtime.", "Security", 5, 5, "2026-04-18"),
    ("ka-oauth-flows", "KnowledgeAsset", "OAuth and SSO Flows", "Supported flows, edge cases and customer quirks.", "Security", 4, 4, "2026-08-02"),
    ("ka-deploy-rollback", "KnowledgeAsset", "Deployment Rollback Runbook", "How to roll back a bad production deploy.", "Platform", 4, 4, "2026-08-25"),
    ("ka-k8s-capacity", "KnowledgeAsset", "Cluster Capacity Planning", "Sizing and scaling heuristics for the production cluster.", "Platform", 3, 3, "2026-01-20"),
    ("ka-etl-schema", "KnowledgeAsset", "Warehouse ETL Schema Mapping", "Mapping from source tables to warehouse models.", "Data", 4, 4, "2026-02-27"),
    ("ka-feature-store", "KnowledgeAsset", "Fraud Feature Store", "Feature definitions and freshness guarantees.", "Data", 3, 3, "2026-06-09"),
    ("ka-model-retrain", "KnowledgeAsset", "Fraud Model Retraining", "When and how the fraud model is retrained and validated.", "Data", 4, 3, "2026-05-02"),
    ("ka-mobile-release", "KnowledgeAsset", "Mobile Release Signing", "App store signing certificates and release steps.", "Mobile", 3, 3, "2026-04-04"),
    ("ka-pricing-rules", "KnowledgeAsset", "Pricing and Discount Rules", "Plan pricing, promotions and discount stacking.", "Product", 3, 3, "2026-08-14"),
    # Processes
    ("proc-month-close", "Process", "Month-End Financial Close", "Monthly revenue recognition and ledger close.", "Finance Ops", 4, 4, "2026-03-31"),
    ("proc-incident", "Process", "Incident Response", "On-call escalation and incident handling.", "Operations", 5, 5, "2026-08-18"),
    ("proc-release", "Process", "Release Process", "Weekly production release.", "Operations", 3, 3, "2026-08-25"),
    # Repositories
    ("repo-billing", "Repository", "billing-engine", "Billing Engine source repository.", "Code", 4, None, "2026-08-30"),
    ("repo-gateway", "Repository", "payment-gateway", "Payment Gateway API source repository.", "Code", 4, None, "2026-08-30"),
    ("repo-etl", "Repository", "warehouse-etl", "ETL jobs source repository.", "Code", 3, None, "2026-08-30"),
    # Decisions
    ("dec-processor", "Decision", "Adopt PayRail as primary processor", "Decision record: processor selection (2024).", "Architecture", 4, None, "2024-11-05"),
    ("dec-warehouse", "Decision", "Move reporting to columnar warehouse", "Decision record: warehouse migration (2026).", "Architecture", 3, None, "2026-02-01"),
    # Skills
    ("sk-python", "Skill", "Python", "Python programming.", "Skill", 3, None, None),
    ("sk-kubernetes", "Skill", "Kubernetes", "Container orchestration.", "Skill", 3, None, None),
    ("sk-sql", "Skill", "SQL", "Relational querying and modelling.", "Skill", 3, None, None),
    ("sk-ml", "Skill", "Machine Learning", "Model training and evaluation.", "Skill", 3, None, None),
    ("sk-payments", "Skill", "Payments Domain", "Card networks, settlement and reconciliation.", "Skill", 4, None, None),
    ("sk-security", "Skill", "Applied Security", "Cryptography, tokens and identity.", "Skill", 4, None, None),
    ("sk-mobile", "Skill", "Mobile Release Engineering", "App signing and store release.", "Skill", 3, None, None),
]

# Documents: id, name, completeness (0..1), category, path, verified
DOCS = [
    ("doc-billing-notes", "Billing Reconciliation Notes", 0.35, "Notes", "wiki/billing/reconcile-notes", "2025-10-02"),
    ("doc-tax-guide", "Invoice Tax Guide", 0.95, "Guide", "wiki/billing/tax-guide", "2026-07-01"),
    ("doc-sso-handbook", "SSO Integration Handbook", 0.95, "Handbook", "wiki/auth/sso-handbook", "2026-08-02"),
    ("doc-key-rotation", "Key Rotation Checklist", 0.40, "Checklist", "wiki/auth/key-rotation", "2025-12-12"),
    ("doc-rollback-runbook", "Rollback Runbook", 0.95, "Runbook", "wiki/platform/rollback", "2026-08-25"),
    ("doc-capacity-notes", "Capacity Planning Notes", 0.30, "Notes", "wiki/platform/capacity", "2025-06-15"),
    ("doc-feature-store", "Feature Store Overview", 0.50, "Overview", "wiki/ml/feature-store", "2026-06-09"),
    ("doc-mobile-signing", "Mobile Signing Steps", 0.40, "Checklist", "wiki/mobile/signing", "2025-11-30"),
    ("doc-pricing", "Pricing Rules Reference", 0.90, "Reference", "wiki/product/pricing", "2026-08-14"),
    ("doc-incident-playbook", "Incident Response Playbook", 0.85, "Playbook", "wiki/ops/incident", "2026-08-18"),
    ("doc-gateway-overview", "Gateway Architecture Overview", 0.55, "Architecture", "wiki/payments/gateway", "2025-09-09"),
    ("doc-pipeline-readme", "Pipeline README", 0.45, "README", "repo/warehouse-etl/README", "2026-05-30"),
    ("doc-release-checklist", "Release Checklist", 0.70, "Checklist", "wiki/ops/release", "2026-08-25"),
]

# (src, rel, dst, evidence, verified)
RELS: list[tuple[str, str, str, str, bool]] = [
    # Team membership
    ("p-alex", "WORKS_IN", "t-payments", "Org chart (synthetic)", True),
    ("p-sofia", "WORKS_IN", "t-payments", "Org chart (synthetic)", True),
    ("p-priya", "WORKS_IN", "t-platform", "Org chart (synthetic)", True),
    ("p-jonas", "WORKS_IN", "t-platform", "Org chart (synthetic)", True),
    ("p-marcus", "WORKS_IN", "t-data", "Org chart (synthetic)", True),
    ("p-omar", "WORKS_IN", "t-data", "Org chart (synthetic)", True),
    ("p-lena", "WORKS_IN", "t-growth", "Org chart (synthetic)", True),
    ("p-tara", "WORKS_IN", "t-growth", "Org chart (synthetic)", True),
    # Team ownership
    ("t-payments", "OWNS", "s-gateway", "Service catalog", True),
    ("t-payments", "OWNS", "s-billing", "Service catalog", True),
    ("t-platform", "OWNS", "s-auth", "Service catalog", True),
    ("t-platform", "OWNS", "s-deploy", "Service catalog", True),
    ("t-data", "OWNS", "s-pipeline", "Service catalog", True),
    ("t-payments", "OWNS", "pr-checkout", "Project charter", True),
    ("t-payments", "OWNS", "pr-subscriptions", "Project charter", True),
    ("t-data", "OWNS", "pr-warehouse", "Project charter", True),
    ("t-data", "OWNS", "pr-fraud", "Project charter", True),
    ("t-growth", "OWNS", "pr-mobile", "Project charter", True),
    ("t-platform", "OWNS", "pr-sso", "Project charter", True),
    # System maintainers
    ("p-alex", "MAINTAINS", "s-billing", "Sole committer to billing-engine for 3 years (synthetic)", True),
    ("p-alex", "MAINTAINS", "s-gateway", "On-call owner of gateway (synthetic)", True),
    ("p-sofia", "MAINTAINS", "s-gateway", "Secondary on-call for gateway (synthetic)", True),
    ("p-jonas", "MAINTAINS", "s-auth", "Auth Service maintainer (synthetic)", True),
    ("p-priya", "MAINTAINS", "s-auth", "Auth Service on-call (synthetic)", True),
    ("p-priya", "MAINTAINS", "s-deploy", "CI/CD maintainer (synthetic)", True),
    ("p-jonas", "MAINTAINS", "s-deploy", "CI/CD maintainer (synthetic)", True),
    ("p-marcus", "MAINTAINS", "s-pipeline", "Only maintainer of ETL jobs (synthetic)", True),
    # Other ownership
    ("p-alex", "OWNS", "repo-billing", "Repository owner (synthetic)", True),
    ("p-sofia", "OWNS", "repo-gateway", "Repository owner (synthetic)", True),
    ("p-marcus", "OWNS", "repo-etl", "Repository owner (synthetic)", True),
    ("p-alex", "OWNS", "proc-month-close", "Runs month-end close each month (synthetic)", True),
    ("p-priya", "OWNS", "proc-incident", "Incident commander rota owner (synthetic)", True),
    ("p-priya", "OWNS", "proc-release", "Release manager (synthetic)", True),
    ("p-alex", "OWNS", "dec-processor", "Author of decision record (synthetic)", True),
    ("p-marcus", "OWNS", "dec-warehouse", "Author of decision record (synthetic)", True),
    # Knowledge holders
    ("p-alex", "KNOWS", "ka-payment-routing", "Authored routing rules (synthetic)", True),
    ("p-alex", "KNOWS", "ka-billing-reconcile", "Built reconciliation job (synthetic)", True),
    ("p-alex", "KNOWS", "ka-invoice-tax", "Implemented tax engine (synthetic)", True),
    ("p-jonas", "KNOWS", "ka-auth-keys", "Performs every key rotation (synthetic)", True),
    ("p-jonas", "KNOWS", "ka-oauth-flows", "Designed OAuth flows (synthetic)", True),
    ("p-priya", "KNOWS", "ka-deploy-rollback", "Wrote rollback runbook (synthetic)", True),
    ("p-priya", "KNOWS", "ka-k8s-capacity", "Sized production cluster (synthetic)", True),
    ("p-marcus", "KNOWS", "ka-etl-schema", "Designed schema mapping (synthetic)", True),
    ("p-omar", "KNOWS", "ka-feature-store", "Built the feature store (synthetic)", True),
    ("p-omar", "KNOWS", "ka-model-retrain", "Runs every retraining (synthetic)", True),
    ("p-lena", "KNOWS", "ka-mobile-release", "Holds signing certificates (synthetic)", True),
    ("p-lena", "KNOWS", "proc-release", "Ships mobile releases (synthetic)", True),
    ("p-jonas", "KNOWS", "proc-incident", "Security incident lead (synthetic)", True),
    ("p-tara", "KNOWS", "ka-pricing-rules", "Product owner of pricing (synthetic)", True),
    # Documented backups (BACKED_BY: asset -> person)
    ("ka-invoice-tax", "BACKED_BY", "p-sofia", "Handover completed Q2 (synthetic)", True),
    ("ka-oauth-flows", "BACKED_BY", "p-priya", "Shadowed SSO launches (synthetic)", True),
    ("ka-deploy-rollback", "BACKED_BY", "p-jonas", "Performed rollback drill (synthetic)", True),
    ("ka-pricing-rules", "BACKED_BY", "p-sofia", "Implemented pricing in checkout (synthetic)", True),
    ("ka-feature-store", "BACKED_BY", "p-marcus", "Suggested backup, not yet confirmed (synthetic)", False),
    # Skills held
    ("p-alex", "KNOWS", "sk-payments", "Skill profile (synthetic)", True),
    ("p-alex", "KNOWS", "sk-python", "Skill profile (synthetic)", True),
    ("p-sofia", "KNOWS", "sk-payments", "Skill profile (synthetic)", True),
    ("p-sofia", "KNOWS", "sk-python", "Skill profile (synthetic)", True),
    ("p-jonas", "KNOWS", "sk-security", "Skill profile (synthetic)", True),
    ("p-priya", "KNOWS", "sk-kubernetes", "Skill profile (synthetic)", True),
    ("p-priya", "KNOWS", "sk-python", "Skill profile (synthetic)", True),
    ("p-priya", "KNOWS", "sk-security", "Skill profile (synthetic)", True),
    ("p-marcus", "KNOWS", "sk-sql", "Skill profile (synthetic)", True),
    ("p-marcus", "KNOWS", "sk-python", "Skill profile (synthetic)", True),
    ("p-omar", "KNOWS", "sk-ml", "Skill profile (synthetic)", True),
    ("p-omar", "KNOWS", "sk-sql", "Skill profile (synthetic)", True),
    ("p-omar", "KNOWS", "sk-python", "Skill profile (synthetic)", True),
    ("p-lena", "KNOWS", "sk-mobile", "Skill profile (synthetic)", True),
    # Skills required by knowledge
    ("ka-payment-routing", "REQUIRES", "sk-payments", "Domain skill needed (synthetic)", True),
    ("ka-billing-reconcile", "REQUIRES", "sk-payments", "Domain skill needed (synthetic)", True),
    ("ka-billing-reconcile", "REQUIRES", "sk-python", "Implemented in Python (synthetic)", True),
    ("ka-invoice-tax", "REQUIRES", "sk-payments", "Domain skill needed (synthetic)", True),
    ("ka-auth-keys", "REQUIRES", "sk-security", "Cryptography skill needed (synthetic)", True),
    ("ka-oauth-flows", "REQUIRES", "sk-security", "Protocol skill needed (synthetic)", True),
    ("ka-deploy-rollback", "REQUIRES", "sk-kubernetes", "Cluster operations (synthetic)", True),
    ("ka-k8s-capacity", "REQUIRES", "sk-kubernetes", "Cluster operations (synthetic)", True),
    ("ka-etl-schema", "REQUIRES", "sk-sql", "SQL modelling (synthetic)", True),
    ("ka-feature-store", "REQUIRES", "sk-sql", "SQL modelling (synthetic)", True),
    ("ka-feature-store", "REQUIRES", "sk-ml", "Feature design (synthetic)", True),
    ("ka-model-retrain", "REQUIRES", "sk-ml", "Model training (synthetic)", True),
    ("ka-model-retrain", "REQUIRES", "sk-python", "Training code (synthetic)", True),
    ("ka-mobile-release", "REQUIRES", "sk-mobile", "Store release steps (synthetic)", True),
    # Contributions
    ("p-alex", "CONTRIBUTES_TO", "pr-subscriptions", "Project staffing (synthetic)", True),
    ("p-alex", "CONTRIBUTES_TO", "pr-checkout", "Project staffing (synthetic)", True),
    ("p-sofia", "CONTRIBUTES_TO", "pr-checkout", "Project staffing (synthetic)", True),
    ("p-sofia", "CONTRIBUTES_TO", "pr-subscriptions", "Project staffing (synthetic)", True),
    ("p-jonas", "CONTRIBUTES_TO", "pr-sso", "Project staffing (synthetic)", True),
    ("p-priya", "CONTRIBUTES_TO", "pr-sso", "Project staffing (synthetic)", True),
    ("p-marcus", "CONTRIBUTES_TO", "pr-warehouse", "Project staffing (synthetic)", True),
    ("p-omar", "CONTRIBUTES_TO", "pr-warehouse", "Project staffing (synthetic)", True),
    ("p-omar", "CONTRIBUTES_TO", "pr-fraud", "Project staffing (synthetic)", True),
    ("p-marcus", "CONTRIBUTES_TO", "pr-fraud", "Project staffing (synthetic)", True),
    ("p-lena", "CONTRIBUTES_TO", "pr-mobile", "Project staffing (synthetic)", True),
    ("p-tara", "CONTRIBUTES_TO", "pr-mobile", "Project staffing (synthetic)", True),
    ("p-tara", "CONTRIBUTES_TO", "pr-checkout", "Project staffing (synthetic)", True),
    # Implementations
    ("repo-billing", "IMPLEMENTS", "s-billing", "Repository README (synthetic)", True),
    ("repo-gateway", "IMPLEMENTS", "s-gateway", "Repository README (synthetic)", True),
    ("repo-etl", "IMPLEMENTS", "s-pipeline", "Repository README (synthetic)", True),
    ("repo-billing", "IMPLEMENTS", "ka-billing-reconcile", "Logic lives in reconcile.py (synthetic)", True),
    ("repo-gateway", "IMPLEMENTS", "ka-payment-routing", "Logic lives in router.py (synthetic)", True),
    ("repo-etl", "IMPLEMENTS", "ka-etl-schema", "Mappings live in models/ (synthetic)", True),
    # System and project dependencies
    ("s-billing", "DEPENDS_ON", "s-gateway", "Billing calls gateway for settlement (synthetic)", True),
    ("s-gateway", "DEPENDS_ON", "s-auth", "Gateway validates tokens via Auth (synthetic)", True),
    ("s-gateway", "DEPENDS_ON", "s-deploy", "Deployed through CI/CD (synthetic)", True),
    ("s-billing", "DEPENDS_ON", "s-deploy", "Deployed through CI/CD (synthetic)", True),
    ("s-pipeline", "DEPENDS_ON", "s-deploy", "Deployed through CI/CD (synthetic)", True),
    ("s-auth", "DEPENDS_ON", "s-deploy", "Deployed through CI/CD (synthetic)", True),
    ("pr-checkout", "DEPENDS_ON", "s-gateway", "Checkout submits payments (synthetic)", True),
    ("pr-subscriptions", "DEPENDS_ON", "s-billing", "Plans are invoiced by Billing (synthetic)", True),
    ("pr-sso", "DEPENDS_ON", "s-auth", "SSO extends Auth (synthetic)", True),
    ("pr-warehouse", "DEPENDS_ON", "s-pipeline", "Warehouse loads via pipeline (synthetic)", True),
    ("pr-fraud", "DEPENDS_ON", "s-pipeline", "Features come from pipeline (synthetic)", True),
    ("pr-fraud", "DEPENDS_ON", "s-gateway", "Scores gateway payments (synthetic)", True),
    ("pr-mobile", "DEPENDS_ON", "s-auth", "App login uses Auth (synthetic)", True),
    ("pr-mobile", "DEPENDS_ON", "s-gateway", "In-app payments (synthetic)", True),
    ("pr-checkout", "USES", "s-auth", "Checkout session auth (synthetic)", True),
    ("pr-subscriptions", "USES", "s-gateway", "Charges cards via gateway (synthetic)", False),
    # Knowledge required by systems, projects and processes
    ("s-billing", "REQUIRES", "ka-billing-reconcile", "Billing cannot be operated without it (synthetic)", True),
    ("s-billing", "REQUIRES", "ka-invoice-tax", "Billing cannot be operated without it (synthetic)", True),
    ("s-gateway", "REQUIRES", "ka-payment-routing", "Gateway cannot be operated without it (synthetic)", True),
    ("s-auth", "REQUIRES", "ka-auth-keys", "Auth cannot be operated without it (synthetic)", True),
    ("s-auth", "REQUIRES", "ka-oauth-flows", "Auth cannot be operated without it (synthetic)", True),
    ("s-pipeline", "REQUIRES", "ka-etl-schema", "Pipeline cannot be operated without it (synthetic)", True),
    ("s-deploy", "REQUIRES", "ka-deploy-rollback", "CI/CD cannot be operated without it (synthetic)", True),
    ("s-deploy", "REQUIRES", "ka-k8s-capacity", "CI/CD cannot be operated without it (synthetic)", True),
    ("pr-fraud", "REQUIRES", "ka-feature-store", "Project needs feature definitions (synthetic)", True),
    ("pr-fraud", "REQUIRES", "ka-model-retrain", "Project needs retraining knowledge (synthetic)", True),
    ("pr-mobile", "REQUIRES", "ka-mobile-release", "Cannot ship without signing (synthetic)", True),
    ("pr-checkout", "REQUIRES", "ka-pricing-rules", "Checkout applies pricing (synthetic)", True),
    ("proc-month-close", "REQUIRES", "ka-billing-reconcile", "Close needs reconciliation (synthetic)", True),
    ("proc-month-close", "REQUIRES", "ka-invoice-tax", "Close needs tax figures (synthetic)", True),
    ("proc-release", "REQUIRES", "ka-deploy-rollback", "Release needs rollback plan (synthetic)", True),
    ("proc-release", "REQUIRES", "ka-mobile-release", "Mobile release step (synthetic)", True),
    ("proc-incident", "REQUIRES", "ka-k8s-capacity", "Incidents need capacity context (synthetic)", True),
    ("proc-incident", "REQUIRES", "ka-deploy-rollback", "Incidents may need rollback (synthetic)", True),
    ("proc-month-close", "DEPENDS_ON", "s-billing", "Close runs on Billing data (synthetic)", True),
]

# subject -> document ids
DOC_LINKS: list[tuple[str, str]] = [
    ("ka-billing-reconcile", "doc-billing-notes"),
    ("ka-invoice-tax", "doc-tax-guide"),
    ("ka-oauth-flows", "doc-sso-handbook"),
    ("s-auth", "doc-sso-handbook"),
    ("ka-auth-keys", "doc-key-rotation"),
    ("ka-deploy-rollback", "doc-rollback-runbook"),
    ("s-deploy", "doc-rollback-runbook"),
    ("ka-k8s-capacity", "doc-capacity-notes"),
    ("ka-feature-store", "doc-feature-store"),
    ("ka-mobile-release", "doc-mobile-signing"),
    ("ka-pricing-rules", "doc-pricing"),
    ("proc-incident", "doc-incident-playbook"),
    ("s-gateway", "doc-gateway-overview"),
    ("dec-processor", "doc-gateway-overview"),
    ("s-pipeline", "doc-pipeline-readme"),
    ("dec-warehouse", "doc-pipeline-readme"),
    ("proc-release", "doc-release-checklist"),
]

SEED_EVENT_ID = "evt-seed-northstar"


def _doc_status(completeness: float | None) -> str:
    if completeness is None:
        return "none"
    return "complete" if completeness >= 0.8 else "partial"


def _label_of(node_id: str, labels: dict[str, str]) -> str:
    return labels[node_id]


def build_statements() -> list[tuple[str, dict[str, Any]]]:
    labels = {n[0]: n[1] for n in NODES}
    labels.update({d[0]: "Document" for d in DOCS})
    doc_by_id = {d[0]: d for d in DOCS}

    best_doc: dict[str, float] = {}
    for subj, doc in DOC_LINKS:
        best_doc[subj] = max(best_doc.get(subj, 0.0), doc_by_id[doc][2])

    stmts: list[tuple[str, dict[str, Any]]] = []
    for nid, label, name, desc, cat, imp, crit, ver in NODES:
        props = {
            "name": name, "description": desc, "category": cat, "importance": imp,
            "criticality": crit, "last_verified": ver, "source": SRC,
            "confidence": 1.0, "synthetic": True,
        }
        if label in ("KnowledgeAsset", "System", "Process", "Decision"):
            props["documentation_status"] = _doc_status(best_doc.get(nid))
        stmts.append(upsert_node(label, nid, props))
    for did, name, comp, cat, path, ver in DOCS:
        stmts.append(upsert_node("Document", did, {
            "name": name, "description": f"Synthetic document: {name}.", "category": cat,
            "completeness": comp, "path": path, "last_verified": ver,
            "documentation_status": _doc_status(comp), "source": SRC,
            "confidence": 1.0, "synthetic": True,
        }))

    def rel_props(evidence: str, verified: bool) -> dict[str, Any]:
        return {
            "evidence": evidence, "verified": verified,
            "verification_status": "verified" if verified else "unverified",
            "inferred": False, "source": SRC, "confidence": 1.0 if verified else 0.5,
            "synthetic": True,
        }

    for src, rel, dst, ev, ok in RELS:
        stmts.append(upsert_rel(labels[src], src, rel, labels[dst], dst, rel_props(ev, ok)))
    for subj, doc in DOC_LINKS:
        stmts.append(upsert_rel(labels[subj], subj, "DOCUMENTED_IN", "Document", doc,
                                rel_props("Documentation link (synthetic)", True)))
    stmts.append(record_event(SEED_EVENT_ID, "seed", "Loaded synthetic Northstar Labs dataset",
                              "2026-12-11T00:00:00+00:00"))
    return stmts


def seed(db: RelateClient) -> dict[str, int]:
    """Idempotently load the synthetic dataset in a single transaction."""
    return db.write_tx(build_statements())


def is_empty(db: RelateClient) -> bool:
    return db.counts()["nodes"] == 0
