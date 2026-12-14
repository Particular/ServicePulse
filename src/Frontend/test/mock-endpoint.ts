import type { DefaultBodyType, PathParams } from "msw";
import { http, HttpResponse, type StrictRequest } from "msw/http";
import type { SetupWorker } from "msw/browser";
import type { SetupServer } from "msw/node";
import type { MockEndpointDynamicOptions, MockEndpointOptions, Method } from "./driver";

export const makeMockEndpoint =
  ({ mockServer }: { mockServer: SetupServer | SetupWorker }) =>
  (endpoint: string, { body, method = "get", status = 200, headers = {}, networkError = false }: MockEndpointOptions) => {
    mockServer.use(
      http[method](endpoint, () => {
        if (networkError) {
          return HttpResponse.error();
        }
        return HttpResponse.json(body, { status: status, headers: headers });
      })
    );
  };

export const makeMockEndpointDynamic =
  ({ mockServer }: { mockServer: SetupServer | SetupWorker }) =>
  (endpoint: string, method: Method = "get", callBack: (url: URL, params: PathParams, request: StrictRequest<DefaultBodyType>) => Promise<MockEndpointDynamicOptions>) => {
    mockServer.use(
      http[method](endpoint, async ({ request, params }) => {
        const url = new URL(request.url.toString());
        const { body, status = 200, headers = {}, networkError = false } = await callBack(url, params, request);
        if (networkError) {
          return HttpResponse.error();
        }
        return HttpResponse.json(body, { status: status, headers: headers });
      })
    );
  };
