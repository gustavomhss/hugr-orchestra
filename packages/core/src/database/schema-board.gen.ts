import { Effect } from "effect"
import type { DatabaseMigration } from "./migration"

export default {
  tables(tx) {
    return Effect.gen(function* () {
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
      yield* tx.run(`
        CREATE TABLE \`board_project\` (
          \`id\` text PRIMARY KEY,
          \`key\` text NOT NULL UNIQUE,
          \`name\` text NOT NULL,
          \`goal\` text NOT NULL,
          \`target_date\` integer,
          \`budget_usd\` real,
          \`repo_project_id\` text,
          \`github_repo\` text,
          \`status\` text NOT NULL,
          \`paused_reason\` text,
          \`auto_accept_intake\` integer DEFAULT false NOT NULL,
          \`github_state\` text NOT NULL,
          \`github_error\` text,
          \`github_issues_etag\` text,
          \`github_comments_etag\` text,
          \`github_since\` integer,
          \`github_synced_at\` integer,
          \`ci_synced_at\` integer,
          \`next_issue_number\` integer NOT NULL,
          \`next_epic_number\` integer NOT NULL,
          \`forecast_late_streak\` integer DEFAULT 0 NOT NULL,
          \`base_sha\` text,
          \`review_tier\` text,
          \`review_accepted_unavailable\` text,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL,
          CONSTRAINT \`fk_board_project_repo_project_id_project_id_fk\` FOREIGN KEY (\`repo_project_id\`) REFERENCES \`project\`(\`id\`) ON DELETE SET NULL
        );
      `)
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
    })
  },
  indexes(tx) {
    return Effect.gen(function* () {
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
    })
  },
} satisfies Record<"tables" | "indexes", DatabaseMigration.Migration["up"]>
