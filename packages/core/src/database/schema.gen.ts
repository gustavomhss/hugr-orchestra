import { Effect } from "effect"
import type { DatabaseMigration } from "./migration"
import boardProject from "./schema-board.gen"

export default {
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_action_ledger\` (
          \`target_id\` text PRIMARY KEY,
          \`generation\` text NOT NULL,
          \`observation\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_apply\` (
          \`preview_id\` text PRIMARY KEY,
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`confirmed_at\` integer NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text,
          \`outcome\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_arm\` (
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`approved_at\` integer NOT NULL,
          \`receipt\` text NOT NULL,
          \`snapshot\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_attestation_ledger\` (
          \`receipt_id\` text PRIMARY KEY,
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`receipt\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_empty_batch\` (
          \`reservation_id\` text PRIMARY KEY,
          \`preview_id\` text NOT NULL UNIQUE,
          \`reserved_at\` integer NOT NULL,
          \`phase\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_empty_member\` (
          \`reservation_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`apply_id\` text NOT NULL,
          \`approval_id\` text NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text NOT NULL,
          CONSTRAINT \`fk_activity_empty_member_reservation_id_activity_empty_batch_reservation_id_fk\` FOREIGN KEY (\`reservation_id\`) REFERENCES \`activity_empty_batch\`(\`reservation_id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_quarantine_custody\` (
          \`target_id\` text PRIMARY KEY,
          \`generation\` text NOT NULL,
          \`identity\` text NOT NULL UNIQUE,
          \`label\` text NOT NULL,
          \`owner\` text NOT NULL,
          \`original_path\` text NOT NULL,
          \`quarantine_path\` text NOT NULL UNIQUE,
          \`phase\` text NOT NULL,
          \`reservation_id\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_restore\` (
          \`preview_id\` text PRIMARY KEY,
          \`apply_id\` text NOT NULL,
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`confirmed_at\` integer NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text NOT NULL,
          \`outcome\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_stop_reservation\` (
          \`reservation_id\` text PRIMARY KEY,
          \`owner_id\` text NOT NULL,
          \`instance_id\` text NOT NULL,
          \`human_id\` text NOT NULL,
          \`phase\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_stop_reservation_target\` (
          \`reservation_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`tree_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`members\` text NOT NULL,
          CONSTRAINT \`fk_activity_stop_reservation_target_reservation_id_activity_stop_reservation_reservation_id_fk\` FOREIGN KEY (\`reservation_id\`) REFERENCES \`activity_stop_reservation\`(\`reservation_id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_suspension_ledger\` (
          \`tree_id\` text PRIMARY KEY,
          \`generation\` text NOT NULL,
          \`mark_id\` text NOT NULL,
          \`phase\` text NOT NULL,
          \`suspended\` text NOT NULL,
          \`uncertain\` text NOT NULL,
          \`pending\` text,
          \`owner_incarnation\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`artifact_worktree_opt_in\` (
          \`registration_id\` text PRIMARY KEY
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`artifact_worktree_placement\` (
          \`artifact_id\` text NOT NULL,
          \`revision\` integer NOT NULL,
          \`registration_id\` text NOT NULL,
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`hash\` text NOT NULL,
          \`generation\` integer NOT NULL,
          CONSTRAINT \`artifact_worktree_placement_pk\` PRIMARY KEY(\`artifact_id\`, \`revision\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`workspace\` (
          \`id\` text PRIMARY KEY,
          \`type\` text NOT NULL,
          \`name\` text DEFAULT '' NOT NULL,
          \`branch\` text,
          \`directory\` text,
          \`extra\` text,
          \`project_id\` text NOT NULL,
          \`time_used\` integer NOT NULL,
          CONSTRAINT \`fk_workspace_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`data_migration\` (
          \`name\` text PRIMARY KEY,
          \`time_completed\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`project_checkpoint\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`fork_id\` text NOT NULL,
          \`boundary\` text NOT NULL,
          \`attempt\` integer NOT NULL,
          \`directory\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`digest\` text NOT NULL,
          \`payload\` text NOT NULL,
          CONSTRAINT \`fk_project_checkpoint_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT "project_checkpoint_attempt_check" CHECK("attempt" in (0, 1))
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`meeting_item\` (
          \`id\` text NOT NULL,
          \`revision\` integer NOT NULL,
          \`meeting_id\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`text\` text NOT NULL,
          \`quote\` text DEFAULT '' NOT NULL,
          \`asserter\` text NOT NULL,
          \`start_ms\` integer,
          \`status\` text DEFAULT 'claimed' NOT NULL,
          \`sent_to_maestro\` integer DEFAULT false NOT NULL,
          \`owner\` text,
          \`counterparty\` text,
          \`due\` text,
          \`state\` text,
          \`for\` text,
          \`created_at\` integer NOT NULL,
          CONSTRAINT \`meeting_item_pk\` PRIMARY KEY(\`id\`, \`revision\`),
          CONSTRAINT \`fk_meeting_item_meeting_id_meeting_id_fk\` FOREIGN KEY (\`meeting_id\`) REFERENCES \`meeting\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`meeting_person\` (
          \`id\` text PRIMARY KEY,
          \`name\` text NOT NULL,
          \`aliases\` text DEFAULT '[]' NOT NULL,
          \`merged_into\` text,
          CONSTRAINT \`fk_meeting_person_merged_into_meeting_person_id_fk\` FOREIGN KEY (\`merged_into\`) REFERENCES \`meeting_person\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`meeting_proposal\` (
          \`id\` text PRIMARY KEY,
          \`meeting_id\` text NOT NULL,
          \`name\` text NOT NULL,
          \`merge_with\` text,
          \`verdict\` text,
          CONSTRAINT \`fk_meeting_proposal_meeting_id_meeting_id_fk\` FOREIGN KEY (\`meeting_id\`) REFERENCES \`meeting\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_meeting_proposal_merge_with_meeting_person_id_fk\` FOREIGN KEY (\`merge_with\`) REFERENCES \`meeting_person\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`meeting_segment\` (
          \`id\` text NOT NULL,
          \`meeting_id\` text NOT NULL,
          \`track\` text NOT NULL,
          \`text\` text NOT NULL,
          \`start_ms\` integer NOT NULL,
          \`end_ms\` integer NOT NULL,
          CONSTRAINT \`meeting_segment_pk\` PRIMARY KEY(\`meeting_id\`, \`id\`),
          CONSTRAINT \`fk_meeting_segment_meeting_id_meeting_id_fk\` FOREIGN KEY (\`meeting_id\`) REFERENCES \`meeting\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`meeting\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text,
          \`title\` text NOT NULL,
          \`time_started\` integer NOT NULL,
          \`time_ended\` integer,
          \`retention\` text DEFAULT 'kept' NOT NULL,
          \`consent\` text DEFAULT 'unknown' NOT NULL,
          \`card_status\` text DEFAULT 'pending' NOT NULL,
          \`card_error\` text,
          \`card_summary\` text DEFAULT '' NOT NULL,
          CONSTRAINT \`fk_meeting_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_execution_attempt\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`phase\` text NOT NULL,
          \`step\` integer NOT NULL,
          \`terminal\` integer DEFAULT false NOT NULL,
          \`started_at\` integer NOT NULL,
          \`dispatched_at\` integer,
          \`finished_at\` integer,
          \`reason\` text,
          \`resolution\` text,
          \`note\` text,
          CONSTRAINT \`fk_session_execution_attempt_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_execution_state\` (
          \`session_id\` text PRIMARY KEY,
          \`attempt_id\` text,
          \`review_attempt_id\` text,
          \`next_step\` integer,
          \`next_terminal\` integer DEFAULT false NOT NULL,
          CONSTRAINT \`fk_session_execution_state_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_execution_tool\` (
          \`attempt_id\` text NOT NULL,
          \`call_id\` text NOT NULL,
          \`name\` text NOT NULL,
          \`executor\` text NOT NULL,
          \`assistant_message_id\` text,
          \`outcome\` text DEFAULT 'unknown' NOT NULL,
          \`source\` text,
          \`evidence\` text,
          CONSTRAINT \`session_execution_tool_pk\` PRIMARY KEY(\`attempt_id\`, \`call_id\`),
          CONSTRAINT \`fk_session_execution_tool_attempt_id_session_execution_attempt_id_fk\` FOREIGN KEY (\`attempt_id\`) REFERENCES \`session_execution_attempt\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`account_state\` (
          \`id\` integer PRIMARY KEY,
          \`active_account_id\` text,
          \`active_org_id\` text,
          CONSTRAINT \`fk_account_state_active_account_id_account_id_fk\` FOREIGN KEY (\`active_account_id\`) REFERENCES \`account\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`account\` (
          \`id\` text PRIMARY KEY,
          \`email\` text NOT NULL,
          \`url\` text NOT NULL,
          \`access_token\` text NOT NULL,
          \`refresh_token\` text NOT NULL,
          \`token_expiry\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`control_account\` (
          \`email\` text NOT NULL,
          \`url\` text NOT NULL,
          \`access_token\` text NOT NULL,
          \`refresh_token\` text NOT NULL,
          \`token_expiry\` integer,
          \`active\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`control_account_pk\` PRIMARY KEY(\`email\`, \`url\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`actions_operation\` (
          \`id\` text PRIMARY KEY,
          \`location_key\` text NOT NULL,
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`workspace_id\` text,
          \`binding_id\` text NOT NULL,
          \`binding_revision\` integer NOT NULL,
          \`provider_kind\` text NOT NULL,
          \`provider_hostname\` text NOT NULL,
          \`provider_api_origin\` text NOT NULL,
          \`provider_project_id\` text NOT NULL,
          \`actor\` text NOT NULL,
          \`client_id\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`target\` text NOT NULL,
          \`expected\` text,
          \`state\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_expires\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`result\` text,
          \`reason\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_activity\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`issue_id\` text,
          \`actor\` text NOT NULL,
          \`action\` text NOT NULL,
          \`reason\` text,
          \`before\` text,
          \`after\` text,
          \`undoes\` text,
          \`undone_by\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_activity_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_attachment\` (
          \`id\` text PRIMARY KEY,
          \`issue_id\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`name\` text NOT NULL,
          \`mime\` text,
          \`size\` integer,
          \`path\` text,
          \`credential_id\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_attachment_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_attachment_credential_id_credential_id_fk\` FOREIGN KEY (\`credential_id\`) REFERENCES \`credential\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_attempt\` (
          \`issue_id\` text NOT NULL,
          \`n\` integer NOT NULL,
          \`seat\` text,
          \`session_id\` text,
          \`worktree\` text,
          \`branch\` text,
          \`pr_number\` integer,
          \`write_paths\` text NOT NULL,
          \`snapshot_sha\` text,
          \`snapshot_tree\` text,
          \`snapshot_at\` integer,
          \`snapshot_blocked\` text,
          \`conflict_base\` text,
          \`conflict_files\` text,
          \`cause\` text,
          \`outcome\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`board_attempt_pk\` PRIMARY KEY(\`issue_id\`, \`n\`),
          CONSTRAINT \`fk_board_attempt_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_bundle_member\` (
          \`bundle_id\` text NOT NULL,
          \`issue_id\` text NOT NULL,
          \`head_sha\` text NOT NULL,
          \`position\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`board_bundle_member_pk\` PRIMARY KEY(\`bundle_id\`, \`issue_id\`),
          CONSTRAINT \`fk_board_bundle_member_bundle_id_board_bundle_id_fk\` FOREIGN KEY (\`bundle_id\`) REFERENCES \`board_bundle\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_bundle_member_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_bundle\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`n\` integer NOT NULL,
          \`branch\` text NOT NULL,
          \`pr_number\` integer,
          \`base_sha\` text NOT NULL,
          \`head_sha\` text NOT NULL,
          \`tree_sha\` text NOT NULL,
          \`rebuilds\` integer DEFAULT 0 NOT NULL,
          \`status\` text NOT NULL,
          \`merged_on\` text,
          \`culprit\` text,
          \`failing\` text,
          \`fix_issue_id\` text,
          \`packages\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_bundle_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_check\` (
          \`id\` text PRIMARY KEY,
          \`issue_id\` text NOT NULL,
          \`attempt\` integer NOT NULL,
          \`kind\` text NOT NULL,
          \`command\` text NOT NULL,
          \`tree_sha\` text NOT NULL,
          \`commit_sha\` text,
          \`outcome\` text NOT NULL,
          \`receipt\` text,
          \`url\` text,
          \`failing\` text NOT NULL,
          \`started_at\` integer NOT NULL,
          \`ended_at\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_check_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_ci_run\` (
          \`run_id\` integer PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`issue_id\` text NOT NULL,
          \`name\` text NOT NULL,
          \`attempt\` integer NOT NULL,
          \`billable_ms\` integer NOT NULL,
          \`cost_usd\` real NOT NULL,
          \`billing_known\` integer DEFAULT false NOT NULL,
          \`discovered_pr\` integer,
          \`observed_pr\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_ci_run_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_ci_run_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_decision\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`issue_id\` text,
          \`epic_id\` text,
          \`question_id\` text NOT NULL,
          \`question\` text NOT NULL,
          \`options\` text NOT NULL,
          \`recommended\` text NOT NULL,
          \`chosen\` text NOT NULL,
          \`chosen_text\` text,
          \`answered_by\` text NOT NULL,
          \`answered_at\` integer NOT NULL,
          \`outcome\` text,
          \`outcome_at\` integer,
          \`supersedes_id\` text,
          \`overturned_by_id\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_decision_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_decision_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE SET NULL,
          CONSTRAINT \`fk_board_decision_epic_id_board_epic_id_fk\` FOREIGN KEY (\`epic_id\`) REFERENCES \`board_epic\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_dependency\` (
          \`issue_id\` text NOT NULL,
          \`depends_on_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`board_dependency_pk\` PRIMARY KEY(\`issue_id\`, \`depends_on_id\`),
          CONSTRAINT \`fk_board_dependency_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_dependency_depends_on_id_board_issue_id_fk\` FOREIGN KEY (\`depends_on_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_epic\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`number\` integer NOT NULL,
          \`title\` text NOT NULL,
          \`goal\` text NOT NULL,
          \`position\` real NOT NULL,
          \`status\` text NOT NULL,
          \`github_milestone\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_epic_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_flake\` (
          \`project_id\` text NOT NULL,
          \`test\` text NOT NULL,
          \`bundle_id\` text NOT NULL,
          \`first_seen\` integer NOT NULL,
          \`count\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`board_flake_pk\` PRIMARY KEY(\`project_id\`, \`test\`),
          CONSTRAINT \`fk_board_flake_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_flake_bundle_id_board_bundle_id_fk\` FOREIGN KEY (\`bundle_id\`) REFERENCES \`board_bundle\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_issue\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`epic_id\` text,
          \`number\` integer NOT NULL,
          \`title\` text NOT NULL,
          \`body\` text NOT NULL,
          \`type\` text NOT NULL,
          \`stage\` text NOT NULL,
          \`position\` real NOT NULL,
          \`estimate\` text,
          \`seat\` text,
          \`session_id\` text,
          \`branch\` text,
          \`pr_number\` integer,
          \`ci_scanned_pr\` integer,
          \`ci_pr_revision\` integer DEFAULT 0 NOT NULL,
          \`ci_scanned_revision\` integer,
          \`hold_before_merge\` integer DEFAULT false NOT NULL,
          \`paused\` integer DEFAULT false NOT NULL,
          \`stage_entered_at\` integer NOT NULL,
          \`github_number\` integer,
          \`github_node_id\` text,
          \`attempts\` integer DEFAULT 0 NOT NULL,
          \`crash_reason\` text,
          \`guardrail_rule\` text,
          \`github_dirty\` integer DEFAULT false NOT NULL,
          \`record\` text,
          \`area\` text,
          \`order\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_issue_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_issue_epic_id_board_epic_id_fk\` FOREIGN KEY (\`epic_id\`) REFERENCES \`board_epic\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_note\` (
          \`id\` text PRIMARY KEY,
          \`issue_id\` text NOT NULL,
          \`author\` text NOT NULL,
          \`kind\` text,
          \`attempt\` integer,
          \`session_id\` text,
          \`body\` text NOT NULL,
          \`github_comment_id\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_note_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* boardProject.up(tx)
      yield* tx.run(`
        CREATE TABLE \`board_question\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`issue_id\` text,
          \`epic_id\` text,
          \`text\` text NOT NULL,
          \`options\` text NOT NULL,
          \`recommended\` text NOT NULL,
          \`cost_of_waiting\` text,
          \`kind\` text,
          \`blocking\` integer NOT NULL,
          \`status\` text NOT NULL,
          \`answer_option\` text,
          \`answer_text\` text,
          \`answered_at\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_question_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_question_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_question_epic_id_board_epic_id_fk\` FOREIGN KEY (\`epic_id\`) REFERENCES \`board_epic\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_queue\` (
          \`issue_id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`head_sha\` text NOT NULL,
          \`urgent\` integer DEFAULT false NOT NULL,
          \`flush\` integer DEFAULT false NOT NULL,
          \`hold\` text,
          \`queued_at\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_queue_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_board_queue_project_id_board_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`board_project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`board_step\` (
          \`id\` text PRIMARY KEY,
          \`issue_id\` text NOT NULL,
          \`position\` integer NOT NULL,
          \`title\` text NOT NULL,
          \`status\` text NOT NULL,
          \`now\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_step_issue_id_board_issue_id_fk\` FOREIGN KEY (\`issue_id\`) REFERENCES \`board_issue\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_artifact_pin\` (
          \`artifact_id\` text NOT NULL,
          \`revision\` integer NOT NULL,
          \`owner\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`capability_artifact_pin_pk\` PRIMARY KEY(\`artifact_id\`, \`revision\`, \`session_id\`),
          CONSTRAINT \`fk_capability_artifact_pin_artifact_id_revision_capability_artifact_id_revision_fk\` FOREIGN KEY (\`artifact_id\`,\`revision\`) REFERENCES \`capability_artifact\`(\`id\`,\`revision\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_artifact_reference\` (
          \`artifact_id\` text NOT NULL,
          \`revision\` integer NOT NULL,
          \`session_id\` text NOT NULL,
          \`pinned\` integer DEFAULT false NOT NULL,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`capability_artifact_reference_pk\` PRIMARY KEY(\`artifact_id\`, \`revision\`, \`session_id\`),
          CONSTRAINT \`fk_capability_artifact_reference_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_capability_artifact_reference_artifact_id_revision_capability_artifact_id_revision_fk\` FOREIGN KEY (\`artifact_id\`,\`revision\`) REFERENCES \`capability_artifact\`(\`id\`,\`revision\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_artifact\` (
          \`id\` text NOT NULL,
          \`revision\` integer NOT NULL,
          \`owner\` text NOT NULL,
          \`producer\` text NOT NULL,
          \`mime\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`hash\` text NOT NULL,
          \`bytes\` integer NOT NULL,
          \`verification\` text NOT NULL,
          \`placement\` text DEFAULT 'global' NOT NULL,
          \`metadata\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`capability_artifact_pk\` PRIMARY KEY(\`id\`, \`revision\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_binding\` (
          \`target_id\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`agent_id\` text NOT NULL,
          \`actions\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`capability_binding_pk\` PRIMARY KEY(\`target_id\`, \`session_id\`, \`agent_id\`),
          CONSTRAINT \`fk_capability_binding_target_id_capability_target_id_fk\` FOREIGN KEY (\`target_id\`) REFERENCES \`capability_target\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_capability_binding_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_child\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`agent_id\` text NOT NULL,
          \`assistant_message_id\` text NOT NULL,
          \`root_call_id\` text NOT NULL,
          \`root_tool_name\` text NOT NULL,
          \`parent_call_id\` text NOT NULL,
          \`ordinal\` integer NOT NULL,
          \`depth\` integer NOT NULL,
          \`tool_name\` text NOT NULL,
          \`request_hash\` text NOT NULL,
          \`state\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_capability_child_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_connection\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`workspace_id\` text,
          \`provider\` text NOT NULL,
          \`label\` text DEFAULT '' NOT NULL,
          \`integration_id\` text NOT NULL,
          \`credential_id\` text,
          \`subject_id\` text NOT NULL,
          \`endpoint\` text NOT NULL,
          \`scope_hash\` text NOT NULL,
          \`generation\` integer DEFAULT 0 NOT NULL,
          \`state\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_capability_connection_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_capability_connection_credential_id_credential_id_fk\` FOREIGN KEY (\`credential_id\`) REFERENCES \`credential\`(\`id\`) ON DELETE SET NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_job\` (
          \`id\` text PRIMARY KEY,
          \`owner\` text NOT NULL,
          \`invocation\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`operation\` text NOT NULL,
          \`creation_key\` text UNIQUE,
          \`request_hash\` text,
          \`state\` text NOT NULL,
          \`connection\` text,
          \`target\` text,
          \`provider_id\` text,
          \`observation\` text NOT NULL,
          \`generation\` integer DEFAULT 0 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_request\` (
          \`id\` text PRIMARY KEY,
          \`idempotency_hash\` text NOT NULL UNIQUE,
          \`principal\` text NOT NULL,
          \`origin\` text NOT NULL,
          \`scope_hash\` text NOT NULL,
          \`action\` text NOT NULL,
          \`target_hash\` text NOT NULL,
          \`payload_hash\` text NOT NULL,
          \`result\` text NOT NULL,
          \`time_created\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`capability_target\` (
          \`id\` text PRIMARY KEY,
          \`connection_id\` text NOT NULL,
          \`environment\` text NOT NULL,
          \`resource\` text NOT NULL,
          \`generation\` integer DEFAULT 0 NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_capability_target_connection_id_capability_connection_id_fk\` FOREIGN KEY (\`connection_id\`) REFERENCES \`capability_connection\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`credential\` (
          \`id\` text PRIMARY KEY,
          \`integration_id\` text,
          \`label\` text NOT NULL,
          \`value\` text NOT NULL,
          \`connector_id\` text,
          \`method_id\` text,
          \`active\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`event_sequence\` (
          \`aggregate_id\` text PRIMARY KEY,
          \`seq\` integer NOT NULL,
          \`owner_id\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`event\` (
          \`id\` text PRIMARY KEY,
          \`aggregate_id\` text NOT NULL,
          \`seq\` integer NOT NULL,
          \`type\` text NOT NULL,
          \`data\` text NOT NULL,
          \`seal_version\` integer,
          \`seal_prev\` text,
          \`seal_hash\` text,
          CONSTRAINT \`fk_event_aggregate_id_event_sequence_aggregate_id_fk\` FOREIGN KEY (\`aggregate_id\`) REFERENCES \`event_sequence\`(\`aggregate_id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_account\` (
          \`owner\` text NOT NULL,
          \`source\` text NOT NULL,
          \`state\` text NOT NULL,
          \`checked_at\` integer NOT NULL,
          \`retry_at\` integer,
          CONSTRAINT \`inbox_account_pk\` PRIMARY KEY(\`owner\`, \`source\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_calendar\` (
          \`owner\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`calendar\` text NOT NULL,
          \`events\` text NOT NULL,
          CONSTRAINT \`inbox_calendar_pk\` PRIMARY KEY(\`owner\`, \`generation\`, \`calendar\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_draft\` (
          \`owner\` text DEFAULT '' NOT NULL,
          \`list_id\` text NOT NULL,
          \`text\` text NOT NULL,
          \`sent\` integer NOT NULL,
          CONSTRAINT \`inbox_draft_pk\` PRIMARY KEY(\`owner\`, \`list_id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_egress\` (
          \`owner\` text DEFAULT '' NOT NULL,
          \`id\` text NOT NULL,
          \`list_id\` text NOT NULL,
          \`text\` text NOT NULL,
          \`thread_id\` text NOT NULL,
          CONSTRAINT \`inbox_egress_pk\` PRIMARY KEY(\`owner\`, \`id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_feed\` (
          \`owner\` text NOT NULL,
          \`id\` text NOT NULL,
          \`source\` text NOT NULL,
          \`url\` text NOT NULL,
          \`name\` text NOT NULL,
          \`initialized\` integer NOT NULL,
          \`seen\` text NOT NULL,
          \`etag\` text,
          \`modified\` text,
          \`state\` text NOT NULL,
          \`checked_at\` integer,
          \`retry_at\` integer,
          CONSTRAINT \`inbox_feed_pk\` PRIMARY KEY(\`owner\`, \`id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_row\` (
          \`owner\` text DEFAULT '' NOT NULL,
          \`source\` text NOT NULL,
          \`external_id\` text NOT NULL,
          \`list_id\` text NOT NULL,
          \`actor\` text NOT NULL,
          \`snippet\` text NOT NULL,
          \`revision\` text,
          \`thread_id\` text NOT NULL,
          \`reply\` integer NOT NULL,
          \`deep_link\` text,
          \`person_id\` text,
          \`commitment_id\` text,
          \`open\` integer NOT NULL,
          \`reveal_at\` integer,
          CONSTRAINT \`inbox_row_pk\` PRIMARY KEY(\`owner\`, \`source\`, \`external_id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`inbox_slack\` (
          \`owner\` text PRIMARY KEY,
          \`value\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`permission\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`action\` text NOT NULL,
          \`resource\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_permission_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`project_directory\` (
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`registration_id\` text NOT NULL UNIQUE,
          \`type\` text,
          \`strategy\` text,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`project_directory_pk\` PRIMARY KEY(\`project_id\`, \`directory\`),
          CONSTRAINT \`fk_project_directory_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT "project_directory_registration_id_nonempty" CHECK(length("registration_id") > 0)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`project\` (
          \`id\` text PRIMARY KEY,
          \`worktree\` text NOT NULL,
          \`vcs\` text,
          \`name\` text,
          \`icon_url\` text,
          \`icon_url_override\` text,
          \`icon_color\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`time_initialized\` integer,
          \`sandboxes\` text NOT NULL,
          \`commands\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_chunk\` (
          \`id\` text PRIMARY KEY,
          \`source_id\` text NOT NULL,
          \`location_id\` text NOT NULL,
          \`start\` integer NOT NULL,
          \`end\` integer NOT NULL,
          \`text\` text NOT NULL,
          \`source_hash\` text NOT NULL,
          \`boundary\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_pipeline\` (
          \`location_id\` text PRIMARY KEY,
          \`parser\` text NOT NULL,
          \`boundary\` text NOT NULL,
          \`tokenizer\` text NOT NULL,
          \`k\` integer NOT NULL,
          \`blocked\` integer DEFAULT 0 NOT NULL,
          \`embedding_model\` text DEFAULT '' NOT NULL,
          \`query_model\` text DEFAULT '' NOT NULL,
          \`dimension\` integer DEFAULT 0 NOT NULL,
          \`numeric_type\` text DEFAULT 'float32' NOT NULL,
          \`metric\` text DEFAULT 'cosine' NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_question\` (
          \`id\` text PRIMARY KEY,
          \`revision_id\` text NOT NULL,
          \`text\` text NOT NULL,
          \`span_source_id\` text NOT NULL,
          \`span_start\` integer NOT NULL,
          \`span_end\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_revision_source\` (
          \`revision_id\` text NOT NULL,
          \`source_id\` text NOT NULL,
          \`content_hash\` text NOT NULL,
          CONSTRAINT \`rag_revision_source_pk\` PRIMARY KEY(\`revision_id\`, \`source_id\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_revision\` (
          \`id\` text PRIMARY KEY,
          \`location_id\` text NOT NULL,
          \`snapshot\` text NOT NULL,
          \`pipeline_hash\` text NOT NULL,
          \`fill\` text NOT NULL,
          \`parser\` text NOT NULL,
          \`boundary\` text NOT NULL,
          \`tokenizer\` text NOT NULL,
          \`k\` integer NOT NULL,
          \`embedding_model\` text DEFAULT '' NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_source\` (
          \`id\` text PRIMARY KEY,
          \`location_id\` text NOT NULL,
          \`path\` text NOT NULL,
          \`content_hash\` text NOT NULL,
          \`status\` text NOT NULL,
          \`reparsed_hash\` text
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_trace\` (
          \`question_id\` text PRIMARY KEY,
          \`hits\` text NOT NULL,
          \`dropped\` text NOT NULL,
          \`k\` integer
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`rag_vector\` (
          \`chunk_id\` text NOT NULL,
          \`model\` text NOT NULL,
          \`location_id\` text NOT NULL,
          \`values\` text NOT NULL,
          CONSTRAINT \`rag_vector_pk\` PRIMARY KEY(\`chunk_id\`, \`model\`)
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`scheduled_task_run\` (
          \`id\` text PRIMARY KEY,
          \`task_id\` text NOT NULL,
          \`slot\` integer,
          \`revision\` integer DEFAULT 0 NOT NULL,
          \`manual_key\` text,
          \`state\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`message_id\` text,
          \`prompt\` text,
          \`error\` text,
          \`owner\` text,
          \`time_claimed\` integer NOT NULL,
          \`time_settled\` integer,
          CONSTRAINT \`fk_scheduled_task_run_task_id_scheduled_task_id_fk\` FOREIGN KEY (\`task_id\`) REFERENCES \`scheduled_task\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`scheduled_task\` (
          \`id\` text PRIMARY KEY,
          \`directory\` text NOT NULL,
          \`name\` text NOT NULL,
          \`prompt\` text NOT NULL,
          \`cadence\` text NOT NULL,
          \`timezone\` text NOT NULL,
          \`minute\` integer NOT NULL,
          \`next\` integer NOT NULL,
          \`enabled\` integer NOT NULL,
          \`runs\` integer NOT NULL,
          \`missed\` integer,
          \`policy\` text DEFAULT 'legacy-browser' NOT NULL,
          \`revision\` integer DEFAULT 0 NOT NULL,
          \`owner\` text,
          \`interval_minutes\` integer,
          \`cron\` text,
          \`catch_up\` text,
          \`repeat_limit\` integer,
          \`skipped\` integer DEFAULT 0 NOT NULL,
          \`disabled_reason\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`message\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_message_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`part\` (
          \`id\` text PRIMARY KEY,
          \`message_id\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_part_message_id_message_id_fk\` FOREIGN KEY (\`message_id\`) REFERENCES \`message\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_context_epoch\` (
          \`session_id\` text PRIMARY KEY,
          \`baseline\` text NOT NULL,
          \`snapshot\` text NOT NULL,
          \`baseline_seq\` integer NOT NULL,
          CONSTRAINT \`fk_session_context_epoch_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_input\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`prompt\` text NOT NULL,
          \`prompt_context\` text,
          \`delivery\` text NOT NULL,
          \`admitted_seq\` integer NOT NULL,
          \`promoted_seq\` integer,
          \`wake_requested\` integer DEFAULT false NOT NULL,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`fk_session_input_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_message\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`type\` text NOT NULL,
          \`seq\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`data\` text NOT NULL,
          CONSTRAINT \`fk_session_message_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session\` (
          \`id\` text PRIMARY KEY,
          \`project_id\` text NOT NULL,
          \`workspace_id\` text,
          \`parent_id\` text,
          \`slug\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`path\` text,
          \`title\` text NOT NULL,
          \`version\` text NOT NULL,
          \`share_url\` text,
          \`summary_additions\` integer,
          \`summary_deletions\` integer,
          \`summary_files\` integer,
          \`summary_diffs\` text,
          \`metadata\` text,
          \`cost\` real DEFAULT 0 NOT NULL,
          \`tokens_input\` integer DEFAULT 0 NOT NULL,
          \`tokens_output\` integer DEFAULT 0 NOT NULL,
          \`tokens_reasoning\` integer DEFAULT 0 NOT NULL,
          \`tokens_cache_read\` integer DEFAULT 0 NOT NULL,
          \`tokens_cache_write\` integer DEFAULT 0 NOT NULL,
          \`revert\` text,
          \`permission\` text,
          \`agent\` text,
          \`model\` text,
          \`subagent_models\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          \`time_compacting\` integer,
          \`time_archived\` integer,
          CONSTRAINT \`fk_session_project_id_project_id_fk\` FOREIGN KEY (\`project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`todo\` (
          \`session_id\` text NOT NULL,
          \`content\` text NOT NULL,
          \`status\` text NOT NULL,
          \`priority\` text NOT NULL,
          \`position\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`todo_pk\` PRIMARY KEY(\`session_id\`, \`position\`),
          CONSTRAINT \`fk_todo_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_share\` (
          \`session_id\` text PRIMARY KEY,
          \`id\` text NOT NULL,
          \`secret\` text NOT NULL,
          \`url\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_session_share_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_apply_target_generation_idx\` ON \`activity_apply\` (\`target_id\`,\`generation\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_arm_target_generation_idx\` ON \`activity_arm\` (\`target_id\`,\`generation\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_attestation_ledger_approval_id_idx\` ON \`activity_attestation_ledger\` (\`approval_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_empty_member_reservation_target_idx\` ON \`activity_empty_member\` (\`reservation_id\`,\`target_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_stop_reservation_target_idx\` ON \`activity_stop_reservation_target\` (\`reservation_id\`,\`target_id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`project_checkpoint_project_time_id_idx\` ON \`project_checkpoint\` (\`project_id\`,\`time_created\`,\`id\`);`,
      )
      yield* tx.run(`CREATE INDEX \`meeting_item_meeting_idx\` ON \`meeting_item\` (\`meeting_id\`);`)
      yield* tx.run(`CREATE INDEX \`meeting_proposal_meeting_idx\` ON \`meeting_proposal\` (\`meeting_id\`);`)
      yield* tx.run(
        `CREATE INDEX \`meeting_segment_meeting_start_idx\` ON \`meeting_segment\` (\`meeting_id\`,\`start_ms\`);`,
      )
      yield* tx.run(`CREATE INDEX \`meeting_session_idx\` ON \`meeting\` (\`session_id\`);`)
      yield* tx.run(
        `CREATE INDEX \`session_execution_attempt_session_idx\` ON \`session_execution_attempt\` (\`session_id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_execution_attempt_phase_idx\` ON \`session_execution_attempt\` (\`phase\`,\`session_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_execution_open_attempt_idx\` ON \`session_execution_attempt\` (\`session_id\`) WHERE "session_execution_attempt"."phase" in ('preparing', 'dispatching', 'held');`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`actions_operation_location_binding_client_idx\` ON \`actions_operation\` (\`location_key\`,\`binding_id\`,\`client_id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`actions_operation_state_expires_idx\` ON \`actions_operation\` (\`state\`,\`time_expires\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`actions_operation_state_updated_idx\` ON \`actions_operation\` (\`state\`,\`time_updated\`);`,
      )
      yield* tx.run(`CREATE INDEX \`board_activity_project_idx\` ON \`board_activity\` (\`project_id\`,\`id\`);`)
      yield* tx.run(`CREATE INDEX \`board_attachment_issue_idx\` ON \`board_attachment\` (\`issue_id\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`board_bundle_number_idx\` ON \`board_bundle\` (\`project_id\`,\`n\`);`)
      yield* tx.run(`CREATE INDEX \`board_check_issue_tree_idx\` ON \`board_check\` (\`issue_id\`,\`tree_sha\`);`)
      yield* tx.run(`CREATE INDEX \`board_ci_run_issue_idx\` ON \`board_ci_run\` (\`issue_id\`);`)
      yield* tx.run(
        `CREATE INDEX \`board_decision_project_idx\` ON \`board_decision\` (\`project_id\`,\`answered_at\`);`,
      )
      yield* tx.run(`CREATE UNIQUE INDEX \`board_epic_number_idx\` ON \`board_epic\` (\`project_id\`,\`number\`);`)
      yield* tx.run(`CREATE UNIQUE INDEX \`board_issue_number_idx\` ON \`board_issue\` (\`project_id\`,\`number\`);`)
      yield* tx.run(
        `CREATE INDEX \`board_issue_stage_idx\` ON \`board_issue\` (\`project_id\`,\`stage\`,\`position\`);`,
      )
      yield* tx.run(`CREATE INDEX \`board_note_issue_idx\` ON \`board_note\` (\`issue_id\`);`)
      yield* tx.run(`CREATE INDEX \`board_question_project_idx\` ON \`board_question\` (\`project_id\`,\`status\`);`)
      yield* tx.run(`CREATE INDEX \`board_queue_project_idx\` ON \`board_queue\` (\`project_id\`,\`queued_at\`);`)
      yield* tx.run(`CREATE INDEX \`board_step_issue_idx\` ON \`board_step\` (\`issue_id\`,\`position\`);`)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`capability_child_parent_ordinal\` ON \`capability_child\` (\`session_id\`,\`assistant_message_id\`,\`parent_call_id\`,\`ordinal\`);`,
      )
      yield* tx.run(`CREATE UNIQUE INDEX \`event_aggregate_seq_idx\` ON \`event\` (\`aggregate_id\`,\`seq\`);`)
      yield* tx.run(`CREATE INDEX \`event_aggregate_type_seq_idx\` ON \`event\` (\`aggregate_id\`,\`type\`,\`seq\`);`)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`permission_project_action_resource_idx\` ON \`permission\` (\`project_id\`,\`action\`,\`resource\`);`,
      )
      yield* tx.run(`CREATE INDEX \`rag_chunk_source_idx\` ON \`rag_chunk\` (\`source_id\`);`)
      yield* tx.run(`CREATE INDEX \`rag_chunk_location_idx\` ON \`rag_chunk\` (\`location_id\`);`)
      yield* tx.run(`CREATE INDEX \`rag_source_location_path\` ON \`rag_source\` (\`location_id\`,\`path\`);`)
      yield* tx.run(`CREATE INDEX \`rag_vector_location_idx\` ON \`rag_vector\` (\`location_id\`);`)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`scheduled_task_run_slot_idx\` ON \`scheduled_task_run\` (\`task_id\`,\`revision\`,\`slot\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`scheduled_task_run_manual_idx\` ON \`scheduled_task_run\` (\`task_id\`,\`manual_key\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`scheduled_task_run_state_idx\` ON \`scheduled_task_run\` (\`state\`,\`time_claimed\`);`,
      )
      yield* tx.run(`CREATE INDEX \`scheduled_task_directory_idx\` ON \`scheduled_task\` (\`directory\`);`)
      yield* tx.run(`CREATE INDEX \`scheduled_task_due_idx\` ON \`scheduled_task\` (\`enabled\`,\`next\`);`)
      yield* tx.run(
        `CREATE INDEX \`message_session_time_created_id_idx\` ON \`message\` (\`session_id\`,\`time_created\`,\`id\`);`,
      )
      yield* tx.run(`CREATE INDEX \`part_message_id_id_idx\` ON \`part\` (\`message_id\`,\`id\`);`)
      yield* tx.run(`CREATE INDEX \`part_session_idx\` ON \`part\` (\`session_id\`);`)
      yield* tx.run(
        `CREATE INDEX \`session_input_wake_pending_idx\` ON \`session_input\` (\`wake_requested\`,\`promoted_seq\`,\`session_id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_input_session_pending_delivery_seq_idx\` ON \`session_input\` (\`session_id\`,\`promoted_seq\`,\`delivery\`,\`admitted_seq\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_input_session_admitted_seq_idx\` ON \`session_input\` (\`session_id\`,\`admitted_seq\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_input_session_promoted_seq_idx\` ON \`session_input\` (\`session_id\`,\`promoted_seq\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_message_session_seq_idx\` ON \`session_message\` (\`session_id\`,\`seq\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_message_session_type_seq_idx\` ON \`session_message\` (\`session_id\`,\`type\`,\`seq\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_message_session_time_created_id_idx\` ON \`session_message\` (\`session_id\`,\`time_created\`,\`id\`);`,
      )
      yield* tx.run(`CREATE INDEX \`session_message_time_created_idx\` ON \`session_message\` (\`time_created\`);`)
      yield* tx.run(`CREATE INDEX \`session_project_idx\` ON \`session\` (\`project_id\`);`)
      yield* tx.run(`CREATE INDEX \`session_workspace_idx\` ON \`session\` (\`workspace_id\`);`)
      yield* tx.run(`CREATE INDEX \`session_parent_idx\` ON \`session\` (\`parent_id\`);`)
      yield* tx.run(
        `CREATE INDEX \`session_project_time_updated_idx\` ON \`session\` (\`project_id\`,\`time_updated\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_time_archived_time_updated_id_idx\` ON \`session\` (\`time_archived\`,\`time_updated\`,\`id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_project_time_archived_time_created_id_idx\` ON \`session\` (\`project_id\`,\`time_archived\`,\`time_created\`,\`id\`);`,
      )
      yield* tx.run(`CREATE INDEX \`todo_session_idx\` ON \`todo\` (\`session_id\`);`)
    })
  },
} satisfies Omit<DatabaseMigration.Migration, "id">
