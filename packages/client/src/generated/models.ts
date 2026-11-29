import type {
  ModelsListInput,
  ModelsListOutput,
  ModelsDefaultInput,
  ModelsDefaultOutput,
  ModelsExecutionInput,
  ModelsExecutionOutput,
} from "./types"
import type { RequestOptions } from "./client"
import type { RequestDescriptor } from "./request"

export function makeModels(
  request: <A>(descriptor: RequestDescriptor, options?: RequestOptions) => Promise<A>,
  sse: <A>(descriptor: RequestDescriptor, options?: RequestOptions) => AsyncIterable<A>,
) {
  return {
    list: (input?: ModelsListInput, requestOptions?: RequestOptions) =>
      request<ModelsListOutput>(
        {
          method: "GET",
          path: `/api/model`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    default: (input?: ModelsDefaultInput, requestOptions?: RequestOptions) =>
      request<ModelsDefaultOutput>(
        {
          method: "GET",
          path: `/api/model/default`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    execution: (input: ModelsExecutionInput, requestOptions?: RequestOptions) =>
      request<ModelsExecutionOutput>(
        {
          method: "POST",
          path: `/api/model/execution`,
          query: { location: input["location"] },
          body: { context: input["context"], model: input["model"], command: input["command"] },
          successStatus: 200,
          declaredStatuses: [404, 400, 503, 401],
          empty: false,
        },
        requestOptions,
      ),
  }
}
