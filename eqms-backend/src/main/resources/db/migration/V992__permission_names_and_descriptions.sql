-- Owner request 2026-12-12: a permission's name and description must be told apart and say what ticking it does.
-- 1. Nine old codes that no server or screen check reads. DEV no longer has them; a database built from the migrations
--    still did, which put two "View Users", two "Create Users" and two "Export Audit Trail" rows in the profile editor.
DELETE FROM permission_set_items
WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (
    'audittrail.module.export',
    'documents.document.manage_relations',
    'documents.revision.edit_metadata',
    'security.users.create',
    'security.users.delete',
    'security.users.reset_password',
    'security.users.update',
    'security.users.view',
    'settings.user.manage'
));
DELETE FROM permissions
WHERE code IN (
    'audittrail.module.export',
    'documents.document.manage_relations',
    'documents.revision.edit_metadata',
    'security.users.create',
    'security.users.delete',
    'security.users.reset_password',
    'security.users.update',
    'security.users.view',
    'settings.user.manage'
);

-- 2. Wording only. Codes do not change, so no profile, policy or SoD rule changes.
UPDATE permissions SET name = 'Open the Audit Trail Menu',
    description = 'Opens the Audit Trail menu and reads the records of every module, with the old and new value of each change.'
    WHERE code = 'audittrail.module.view';
UPDATE permissions SET name = 'Read Audit and Signature Records',
    description = 'Reads audit and electronic signature records where other screens and reports show them. To open the Audit Trail menu, tick Open the Audit Trail Menu.'
    WHERE code = 'audit.view';
UPDATE permissions SET name = 'Record Restore Rehearsals',
    description = 'Records a restore or a restore rehearsal so that it can be approved, and is told when a rehearsal is overdue.'
    WHERE code = 'backup.rehearsal.record';
UPDATE permissions SET name = 'Approve Restore Records',
    description = 'Approves, with an electronic signature, a restore record made by someone else, and is told when one is waiting.'
    WHERE code = 'backup.rehearsal.approve';
UPDATE permissions SET name = 'View System-Wide Dashboard Figures',
    description = 'Shows the dashboard cards that count the whole system: audit figures, publishing failures and system monitoring.'
    WHERE code = 'dashboard.admin.view';
UPDATE permissions SET name = 'Receive Controlled Copy Print Files',
    description = 'Lets this person be chosen in Controlled Copies Policy as the Document Control Officer who receives the printable files instead of the requester.'
    WHERE code = 'documents.controlled_copy.receive_as_dco';
UPDATE permissions SET name = 'View Own Controlled Copies',
    description = 'Opens Controlled Copies and shows the copies the person requested or received. For every copy, tick View All Controlled Copies.'
    WHERE code = 'documents.controlled_copy.view';
UPDATE permissions SET name = 'Review Controlled Copy Mismatches',
    description = 'Reviews mismatches between a controlled copy batch and its copies, and reads revision signature records. Does not give access to documents.'
    WHERE code = 'documents.admin.view';
UPDATE permissions SET name = 'Old Segregation Rules Setting (not used)',
    description = 'An old setting that no screen uses. Segregation rules are managed with Manage Segregation of Duties. Ticking this has no use.'
    WHERE code = 'documents.admin.manage_workflow_roles';
UPDATE permissions SET name = 'Edit Draft Revision Details',
    description = 'Changes the information of a revision in Draft, such as its title and description. Does not change the file.'
    WHERE code = 'documents.revision.update_draft_metadata';
UPDATE permissions SET name = 'Update Draft Document Metadata (not used)',
    description = 'Not used by any function: ticking it changes nothing. To edit a Draft document, tick Edit Draft Document Details.'
    WHERE code = 'documents.document.update_metadata';
UPDATE permissions SET name = 'Edit Draft Document Details',
    description = 'Edits a document still in Draft: your own as Author, or any one together with Act on Behalf of Others in Document Control.'
    WHERE code = 'documents.document.edit_metadata';
UPDATE permissions SET name = 'View Documents',
    description = 'Opens the document records the person may see. For every record including drafts, tick View All Document Records.'
    WHERE code = 'documents.document.view';
UPDATE permissions SET name = 'Create Documents',
    description = 'Creates a new document and sets its flow, and imports an existing paper document with its number and history (Legacy Import).'
    WHERE code = 'documents.document.create';
UPDATE permissions SET name = 'Upload Draft Revision File',
    description = 'Uploads or replaces the source file of a Draft revision on which the person is the Author.'
    WHERE code = 'documents.revision.upload_source';
UPDATE permissions SET name = 'Send Draft File to Office Online',
    description = 'Puts the working copy of a Draft revision on Office Online or updates it there.'
    WHERE code = 'documents.revision.sync_onlyoffice';
UPDATE permissions SET name = 'Edit Draft File in Office Online',
    description = 'Opens the source file of a revision in Office Online to edit its content.'
    WHERE code = 'documents.revision.edit_onlyoffice';
UPDATE permissions SET name = 'Act on Behalf of Others in Document Control',
    description = 'Works on controlled copies and revisions of other people, and creates documents, as the Document Control Officer does. Never edits the Draft of another Author.'
    WHERE code = 'documents.workspace.operate';
UPDATE permissions SET name = 'Complete Revision Training',
    description = 'Completes the training step of a revision in Pending Training, in Document Control, and is told when it is ready.'
    WHERE code = 'documents.training.complete';
UPDATE permissions SET name = 'Complete Revision Training (planner)',
    description = 'Same effect as Complete Revision Training. Tick only one of the two. It does not manage training plans.'
    WHERE code = 'documents.training.manage';
UPDATE permissions SET name = 'Complete Revision Training (training staff)',
    description = 'Same effect as Complete Revision Training: completes the training step of a revision. It does not manage training materials.'
    WHERE code = 'training.material.manage';
UPDATE permissions SET name = 'QA Manager Notification Recipient',
    description = 'A label for notification rules that name it as recipient. No rule names it at present, and it opens no screen.'
    WHERE code = 'notifications.recipient.qa_manager';
UPDATE permissions SET name = 'Edit Preferences (not used)',
    description = 'Not checked by any function: everyone who can open Preferences changes their own settings.'
    WHERE code = 'preferences.module.edit';
UPDATE permissions SET name = 'Open Reports',
    description = 'Opens the Reports menu: templates in use, scheduled reports and your own report history. Does not generate or download.'
    WHERE code = 'report.module.view';
UPDATE permissions SET name = 'Generate, Schedule and Download Reports',
    description = 'A broad right: generates and downloads reports, creates and changes your own schedules, and manages report file retention and legal holds.'
    WHERE code = 'report.module.export';
UPDATE permissions SET name = 'View Report Templates in Use',
    description = 'Lists the report templates that can be run. Does not show their settings.'
    WHERE code = 'reports.catalog.view';
UPDATE permissions SET name = 'View Report Template Settings',
    description = 'Opens the report templates and reads their settings; it changes nothing.'
    WHERE code = 'reports.definition.view';
UPDATE permissions SET name = 'Manage Report Templates',
    description = 'Creates, changes, deletes and sends report templates for approval.'
    WHERE code = 'reports.definition.manage';
UPDATE permissions SET name = 'Download Report Files',
    description = 'Downloads the files of the reports the person may see.'
    WHERE code = 'reports.artifact.download';
UPDATE permissions SET name = 'Withdraw Any Knowledge Base Share',
    description = 'Withdraws any share of a folder or document in the Knowledge Base, whoever made it. Changes nothing in Document Control.'
    WHERE code = 'security.object_rules.manage';
UPDATE permissions SET name = 'Create and Edit Access Profiles',
    description = 'Creates, changes, deactivates and copies Access Profiles. Giving a profile to people needs Assign Access Profiles.'
    WHERE code = 'security.access_profiles.update';
UPDATE permissions SET name = 'Assign Access Profiles',
    description = 'Chooses which users hold an Access Profile and which Permission Sets and Workflow Roles it contains.'
    WHERE code = 'security.access_profiles.assign';
UPDATE permissions SET name = 'Create and Edit Permission Sets',
    description = 'Creates, changes, copies and deactivates Permission Sets and chooses the permissions in each.'
    WHERE code = 'security.permission_sets.update';
UPDATE permissions SET name = 'Manage Configuration: General',
    description = 'Changes the General page of Configuration: system name, branding, sign-in screen, display options and maintenance mode.'
    WHERE code = 'settings.config_general.manage';
UPDATE permissions SET name = 'Open Training Management',
    description = 'Opens the Training Management menu. What is seen inside depends on the other Training permissions.'
    WHERE code = 'training.module.view';
UPDATE permissions SET name = 'Record Trainee Results',
    description = 'Records the result of each trainee while a training of your department is In Progress.'
    WHERE code = 'training.assessment.record';
UPDATE permissions SET name = 'View the Assessment Library',
    description = 'Sees the tests and checklists of the Training Assessments library and their paper form. Changes nothing.'
    WHERE code = 'training.assessment.view';
UPDATE permissions SET name = 'Create and Edit Own Assessments',
    description = 'Creates tests and checklists, and changes, sends for approval or revises the ones you created. Does not approve them.'
    WHERE code = 'training.assessment.manage';
UPDATE permissions SET name = 'Create and Edit All Assessments',
    description = 'Creates tests and checklists, and changes, sends for approval or revises any of them, whoever created it. Does not approve them.'
    WHERE code = 'training.assessment.manage_all';
UPDATE permissions SET name = 'Approve Assessments',
    description = 'Approves a test or checklist with an electronic signature so training can use it. Never the person who last changed it.'
    WHERE code = 'training.assessment.approve';
UPDATE permissions SET name = 'Prepare Training Matrices',
    description = 'Creates, edits, submits and upgrades the training matrix of your own department. Other departments need Act on Training of All Departments.'
    WHERE code = 'training.matrix.manage';
UPDATE permissions SET name = 'Prepare Senior Management Matrices',
    description = 'Prepares the matrix of a senior manager, one for each person in a Position marked as senior management. Also needs Prepare Training Matrices.'
    WHERE code = 'training.matrix.manage_senior';
UPDATE permissions SET name = 'Approve Training Matrices',
    description = 'Approves or rejects a matrix sent to you, never one you prepared. Matrices of other departments need access to those departments.'
    WHERE code = 'training.matrix.approve';
UPDATE permissions SET name = 'Act on Training of All Departments',
    description = 'Lets your other Training permissions work on every department, not only your own. On its own it does nothing.'
    WHERE code = 'training.scope.all';
UPDATE permissions SET name = 'Manage Training Master Data',
    description = 'Work Positions, training vendors, review checklists, annual mandatory topics, training notifications and plant-wide matrices.'
    WHERE code = 'training.admin.manage';
UPDATE permissions SET name = 'View Training Administration (not used)',
    description = 'Opens no screen on its own: every Training Administration screen has its own permission.'
    WHERE code = 'training.admin.view';
UPDATE permissions SET name = 'Show Training Properties Menus',
    description = 'Shows the Training Properties and Training Code Rules menus. To read the values, also tick View Training Settings.'
    WHERE code = 'training.admin.properties.view';
UPDATE permissions SET name = 'View Training Settings',
    description = 'Reads Training Properties, Training Code Rules, review checklists and annual mandatory topics.'
    WHERE code = 'training.settings.view';
UPDATE permissions SET name = 'Change Training Settings',
    description = 'Changes Training Properties and Training Code Rules.'
    WHERE code = 'training.settings.manage';
UPDATE permissions SET name = 'View Requirement Templates (not used)',
    description = 'No screen exists for this yet: ticking it changes nothing.'
    WHERE code = 'training.admin.requirement_templates.view';
UPDATE permissions SET name = 'View Create a Quiz (not used)',
    description = 'No screen exists for this: tests are made in Training Assessments. Ticking it changes nothing.'
    WHERE code = 'training.admin.quiz.view';
UPDATE permissions SET name = 'View Curriculums (not used)',
    description = 'No screen exists for this yet: ticking it changes nothing.'
    WHERE code = 'training.admin.curriculums.view';
UPDATE permissions SET name = 'Manage Training Assignments (not used)',
    description = 'Not checked by any function: ticking it changes nothing. Training is assigned through Matrices, Requirements and Activities.'
    WHERE code = 'training.assignment.manage';
UPDATE permissions SET name = 'Choose Training Approvers',
    description = 'Chooses or changes the person who handles a review or approval step in Training Management.'
    WHERE code = 'training.approval.designate';
UPDATE permissions SET name = 'Hand Over a Training Approval',
    description = 'Moves a waiting review or approval step to another eligible person, with a reason.'
    WHERE code = 'training.approval.reassign';
UPDATE permissions SET name = 'Training Quality Manager (label)',
    description = 'Marks the Quality Manager who approves training content with the unit head (SOP.0003 5.3.5). A label only: approving needs Approve Training Content.'
    WHERE code = 'training.quality_manager';
UPDATE permissions SET name = 'Expire Controlled Copy',
    description = 'Expire a controlled copy according to its validity policy.'
    WHERE code = 'documents.controlled_copy.expire';
UPDATE permissions SET name = 'Print Controlled Copy File',
    description = 'Print an authorized controlled copy file.'
    WHERE code = 'documents.controlled_copy.print';
UPDATE permissions SET name = 'Report Controlled Copy Lost/Damaged',
    description = 'Report a distributed controlled copy as lost or damaged.'
    WHERE code = 'documents.controlled_copy.report_lost_damaged';
UPDATE permissions SET name = 'Upload Controlled Copy Evidence',
    description = 'Upload evidence for a lost or damaged controlled copy.'
    WHERE code = 'documents.controlled_copy.upload_evidence';
UPDATE permissions SET name = 'Complete Revision Training (old rule)',
    description = 'Only on a database built from the migrations: its Complete Training rule still asks for this old permission.'
    WHERE code = 'documents.revision.complete_training';
