import type { Pack } from "./manifest"
import actionlint from "@orchestra/core/toolkit/packs/actionlint"
import astGrep from "@orchestra/core/toolkit/packs/ast-grep"
import buf from "./packs/buf"
import controllerGen from "./packs/controller-gen"
import datafusionCli from "./packs/datafusion-cli"
import datamodelCodegen from "./packs/datamodel-codegen"
import gitleaks from "@orchestra/core/toolkit/packs/gitleaks"
import gocqlxSchemagen from "./packs/gocqlx-schemagen"
import kiota from "./packs/kiota"
import kopium from "./packs/kopium"
import kubeconform from "@orchestra/core/toolkit/packs/kubeconform"
import kyselyCodegen from "./packs/kysely-codegen"
import modelina from "./packs/modelina"
import ogen from "./packs/ogen"
import openapiGenerator from "./packs/openapi-generator"
import orval from "./packs/orval"
import postgresLanguageServer from "./packs/postgres-language-server"
import protocGenEs from "./packs/protoc-gen-es"
import sqlc from "./packs/sqlc"
import sqlglot from "./packs/sqlglot"
import sqlx from "./packs/sqlx"
import squawk from "@orchestra/core/toolkit/packs/squawk"

// One import and one entry per pack (ruling M6-1); `script/toolkit-pack.ts add` writes both. Keyed by each pack's own
// id, in the order the toolkit lists them.
export const ENGINES = {
  [actionlint.id]: actionlint,
  [astGrep.id]: astGrep,
  [sqlc.id]: sqlc,
  [buf.id]: buf,
  [gitleaks.id]: gitleaks,
  [kiota.id]: kiota,
  [orval.id]: orval,
  [protocGenEs.id]: protocGenEs,
  [openapiGenerator.id]: openapiGenerator,
  [datamodelCodegen.id]: datamodelCodegen,
  [ogen.id]: ogen,
  [sqlx.id]: sqlx,
  [controllerGen.id]: controllerGen,
  [kubeconform.id]: kubeconform,
  [kopium.id]: kopium,
  [squawk.id]: squawk,
  [postgresLanguageServer.id]: postgresLanguageServer,
  [sqlglot.id]: sqlglot,
  [kyselyCodegen.id]: kyselyCodegen,
  [datafusionCli.id]: datafusionCli,
  [gocqlxSchemagen.id]: gocqlxSchemagen,
  [modelina.id]: modelina,
} satisfies Readonly<Record<string, Pack>>
