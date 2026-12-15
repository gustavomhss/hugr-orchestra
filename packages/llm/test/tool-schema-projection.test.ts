import { describe, expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { QuestionInput, ReadToolInput } from "@orchestra/schema/board"
import { LLM } from "../src"
import { OpenAIChat } from "../src/protocols"
import { chatGPTRoute } from "../src/protocols/openai-responses"
import { ToolSchemaProjection } from "../src/protocols/utils/tool-schema"
import { Auth, LLMClient } from "../src/route"
import { it } from "./lib/effect"

describe("tool schema projections", () => {
  test("moonshot strips $ref siblings and converts tuple arrays to a schema object", () => {
    expect(
      ToolSchemaProjection.moonshot({
        type: "object",
        properties: {
          linked: { $ref: "#/$defs/Linked", description: "drop me" },
          tuple: { type: "array", items: [{ type: "string" }, { type: "number" }] },
          prefixTuple: { type: "array", prefixItems: [{ type: "boolean" }, { type: "string" }] },
        },
      }),
    ).toEqual({
      type: "object",
      properties: {
        linked: { $ref: "#/$defs/Linked" },
        tuple: { type: "array", items: { anyOf: [{ type: "string" }, { type: "number" }] } },
        prefixTuple: { type: "array", items: { anyOf: [{ type: "boolean" }, { type: "string" }] } },
      },
    })
  })

  test("gemini handles numeric enums, dangling required fields, untyped arrays, and scalar object keys", () => {
    expect(
      ToolSchemaProjection.gemini({
        type: "object",
        required: ["status", "missing"],
        properties: {
          status: { type: "integer", enum: [1, 2] },
          tags: { type: "array" },
          name: { type: "string", properties: { ignored: { type: "string" } }, required: ["ignored"] },
        },
      }),
    ).toEqual({
      type: "object",
      required: ["status"],
      properties: {
        status: { type: "string", enum: ["1", "2"] },
        tags: { type: "array", items: { type: "string" } },
        name: { type: "string" },
      },
    })
  })

  test("openai keeps one flat object top-level schema", () => {
    expect(
      ToolSchemaProjection.openAI({
        anyOf: [
          {
            type: "object",
            properties: {
              path: { type: "string" },
              maybe: { anyOf: [{ type: "string" }, { type: "null" }] },
            },
          },
          { type: "object", properties: { resource: { type: "string" } } },
        ],
      }),
    ).toEqual({
      type: "object",
      properties: {
        path: { type: "string" },
        maybe: { type: "string" },
        resource: { type: "string" },
      },
      additionalProperties: false,
    })
  })

  it.effect("advertises both board_question actions alongside board_read on the plan route", () =>
    Effect.gen(function* () {
      const tools = Object.entries({ board_read: Schema.Struct(ReadToolInput.fields), board_question: QuestionInput }).map(([name, input]) => {
        const doc = Schema.toJsonSchemaDocument(input)
        return { name, description: name, inputSchema: { ...doc.schema, $defs: doc.definitions } }
      })
      const model = chatGPTRoute.model({ id: "gpt-5.6-luna" })
      const prepared = yield* LLMClient.prepare(LLM.request({ model, prompt: "List projects", tools }))
      const body = Schema.decodeUnknownSync(Schema.Struct({
        tools: Schema.Array(Schema.Struct({
          name: Schema.String,
          tools: Schema.Array(Schema.Struct({ name: Schema.String, parameters: Schema.Record(Schema.String, Schema.Unknown) })),
        })),
      }))(prepared.body)
      const group = body.tools[0]!
      expect(group.name).toBe("orchestra")
      expect(group.tools.map((tool) => tool.name)).toEqual(["board_read", "board_question"])
      for (const { parameters } of group.tools) {
        expect(parameters.type).toBe("object")
        for (const keyword of ["$ref", "oneOf", "anyOf", "allOf", "enum", "const", "not"])
          expect(parameters).not.toHaveProperty(keyword)
      }
      const question = group.tools[1]!.parameters
      expect(question.properties).toMatchObject({
        action: { type: "string", enum: ["ask", "withdraw"] },
        options: {
          type: "array",
          items: { $ref: "#/$defs/Board.Option" },
          allOf: [{ minItems: 2 }, { maxItems: 4 }],
        },
        id: { type: "string" },
        text: { type: "string" },
      })
      expect(question.required).toEqual(["action", "project", "reason"])
      expect(question.$defs).toMatchObject({ "Board.Option": { type: "object" } })
      expect(Schema.is(QuestionInput)({ action: "withdraw", project: "QA", reason: "No id" })).toBe(false)
      expect(Schema.is(QuestionInput)({ action: "ask", project: "QA", reason: "No options" })).toBe(false)
    }),
  )

  test("follows local root aliases, keeps property references and preserves all discriminators", () => {
    const leaf = { $ref: "#/$defs/Choice" }
    const definitions = {
      "Named/Union": { oneOf: [{ $ref: "#/$defs/First" }, { $ref: "#/$defs/Last" }] },
      First: { properties: { action: { const: "first" }, nested: leaf }, required: ["action", "nested"] },
      Last: { properties: { action: { const: "last" }, id: { type: "number" } }, required: ["action", "id"] },
      Choice: { type: "object", properties: { next: leaf } },
    }
    const input = { $ref: "#/$defs/Named~1Union", $defs: definitions }
    expect(ToolSchemaProjection.openAI(input)).toEqual({
      type: "object",
      properties: { action: { type: "string", enum: ["first", "last"] }, nested: leaf, id: { type: "number" } },
      required: ["action"],
      additionalProperties: false,
      $defs: definitions,
    })
    expect(input.$ref).toBe("#/$defs/Named~1Union")
  })

  test("retains shared fields and combines required keys of root intersections", () => {
    const result = ToolSchemaProjection.openAI({
      properties: { context: { type: "string" } },
      allOf: [
        { properties: { name: { type: "string" } }, required: ["name"] },
        { properties: { amount: { type: "number" } }, required: ["amount"] },
      ],
    })
    expect(result.required).toEqual(["name", "amount"])
    expect(result.properties).toEqual({ name: { type: "string" }, amount: { type: "number" }, context: { type: "string" } })
    expect(result).not.toHaveProperty("allOf")
  })

  it.effect("applies model compatibility before protocol projection", () =>
    Effect.gen(function* () {
      const model = OpenAIChat.route
        .with({ endpoint: { baseURL: "https://api.openai.test/v1/" }, auth: Auth.bearer("test") })
        .model({ id: "kimi-k2", compatibility: { toolSchema: "moonshot" } })
      const prepared = yield* LLMClient.prepare<OpenAIChat.OpenAIChatBody>(
        LLM.request({
          model,
          prompt: "Use the tool.",
          tools: [
            {
              name: "lookup",
              description: "Lookup data.",
              inputSchema: {
                type: "object",
                anyOf: [
                  {
                    type: "object",
                    properties: {
                      tuple: { type: "array", items: [{ type: "string" }, { type: "number" }] },
                      linked: { $ref: "#/$defs/Linked", description: "drop me" },
                    },
                  },
                ],
              },
            },
          ],
        }),
      )

      expect(prepared.body.tools?.[0]?.function.parameters).toEqual({
        type: "object",
        properties: {
          tuple: { type: "array", items: { anyOf: [{ type: "string" }, { type: "number" }] } },
          linked: { $ref: "#/$defs/Linked" },
        },
        additionalProperties: false,
      })
    }),
  )
})
