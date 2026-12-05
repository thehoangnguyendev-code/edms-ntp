// Subtab Components
export { DocumentRevisionsTab } from './DocumentRevisionsTab';
export { ReviewersTab } from './ReviewersTab';
export { ApproversTab } from './ApproversTab';
export { ControlledCopiesTab } from './ControlledCopiesTab';
export { RelatedDocumentsTab } from './RelatedDocumentsTab';
export { CorrelatedDocumentsTab } from './CorrelatedDocumentsTab';

// Shared Components
export { DocumentRelationships } from './components/DocumentRelationships';

// Types
export type {
    Revision,
    ParentDocument,
    RelatedDocument,
    Reviewer,
    Approver,
    ReviewFlowType,
    ControlledCopy,
    Knowledge
} from '@/features/documents/document-list/document-creation/new-tabs/subtabs/subtabs.types';
