import { CheckSquare } from 'lucide-react';
import { PlaceholderPhaseView } from '../components/common/PlaceholderPhaseView.jsx';

export function ApprovalCenterPlaceholderPage() {
  return (
    <PlaceholderPhaseView
      icon={CheckSquare}
      phaseLabel="Phase 3 Module (Placeholder)"
      title="Human-in-the-Loop Approval Center"
      summary="Consequential supply-chain actions recommended by the RecallPilot AI agent—such as placing a batch on regulatory hold, quarantining distributor inventory, or dispatching recall notifications—will require explicit human sign-off here before execution."
      plannedCapabilities={[
        'Review queue for AI-proposed quarantine orders, recall notices, and supplier alerts.',
        'Side-by-side evidence citations linking every recommendation to MongoDB & PDF records.',
        'Approve, modify scope, or reject actions with mandatory operator rationale.',
      ]}
    />
  );
}
