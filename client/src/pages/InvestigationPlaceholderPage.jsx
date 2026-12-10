import { FileSearch } from 'lucide-react';
import { PlaceholderPhaseView } from '../components/common/PlaceholderPhaseView.jsx';

export function InvestigationPlaceholderPage() {
  return (
    <PlaceholderPhaseView
      icon={FileSearch}
      phaseLabel="Phase 2–3 Module (Placeholder)"
      title="Autonomous Investigation Workspace"
      summary="In the next development phase, this workspace will host the central RecallPilot AI agent. Given an incident such as HNY-2026-104, the agent will autonomously query MongoDB records, trace supply-chain movements, parse uploaded PDF certificates, flag quantity or documentation discrepancies, and assemble an evidence-backed recall recommendation."
      plannedCapabilities={[
        'Autonomous multi-step incident investigation run triggered from Incidents or Batches.',
        'Cross-checking batch production quantities against warehouse, shipment, and invoice logs.',
        'PDF document ingestion & OCR evidence extraction (e.g., missing microbiology certificates).',
        'Structured root-cause hypothesis and affected distributor/retailer exposure report.',
      ]}
    />
  );
}
