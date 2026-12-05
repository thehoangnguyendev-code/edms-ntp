// Subtab Components
export { DocumentRevisionsTab } from './DocumentRevisionsTab';
export { ReviewersTab } from './ReviewersTab';
export { ApproversTab } from './ApproversTab';
export { ControlledCopiesTab } from './ControlledCopiesTab';
export { UncontrolledCopiesTab } from './UncontrolledCopiesTab';
export { RelatedDocumentsTab } from './RelatedDocumentsTab';
export { CorrelatedDocumentsTab } from './CorrelatedDocumentsTab';

// Shared Components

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
} from '@/features/documents/document-detail/tabs/subtabs/subtabs.types';
