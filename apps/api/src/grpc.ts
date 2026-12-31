import { fromJson, toBinary } from "@bufbuild/protobuf";
import type { DescMessage, MessageShape } from "@bufbuild/protobuf";
import { Metadata, Server, status } from "@grpc/grpc-js";
import type { handleUnaryCall, ServiceError } from "@grpc/grpc-js";
import Database from "better-sqlite3";
import { HTTPException } from "hono/http-exception";
import { decodeProtobuf } from "./encoding.ts";
import { PROJECT_HEADER } from "./constants.ts";
import { projectOf } from "./projects.ts";
import {
  InvalidRequest,
  logsSignal,
  MAX_BODY_BYTES,
  metricsSignal,
  receive,
  tracesSignal,
} from "./signals.ts";
import type { Signal } from "./signals.ts";

export function createGrpcServer(db: Database.Database) {
  const server = new Server({ "grpc.max_receive_message_length": MAX_BODY_BYTES });
  addSignal(server, tracesSignal(db));
  addSignal(server, logsSignal(db));
  addSignal(server, metricsSignal(db));
  return server;
}

function addSignal<Input extends DescMessage>(server: Server, signal: Signal<Input>) {
  const { input, output, parent, name } = signal.method;

  const handle: handleUnaryCall<MessageShape<Input>, Uint8Array> = (call, callback) => {
    try {
      const [project] = call.metadata.get(PROJECT_HEADER);
      const response = receive(signal, call.request, projectOf(project?.toString()));
      callback(null, toBinary(output, fromJson(output, response)));
    } catch (error) {
      callback(toServiceError(error));
    }
  };

  server.addService(
    {
      [name]: {
        path: `/${parent.typeName}/${name}`,
        requestStream: false,
        responseStream: false,
        requestSerialize: (request: MessageShape<Input>) => Buffer.from(toBinary(input, request)),
        requestDeserialize: (bytes: Buffer) => decodeProtobuf(input, bytes),
        responseSerialize: (response: Uint8Array) => Buffer.from(response),
        responseDeserialize: (bytes: Buffer) => bytes,
      },
    },
    { [name]: handle },
  );
}

function toServiceError(error: unknown): ServiceError {
  if (error instanceof InvalidRequest || error instanceof HTTPException) {
    return serviceError(status.INVALID_ARGUMENT, error.message);
  } else if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_BUSY")) {
    return serviceError(status.UNAVAILABLE, "Database is locked");
  } else {
    console.error(error);
    return serviceError(status.INTERNAL, "Internal server error");
  }
}

function serviceError(code: status, details: string): ServiceError {
  return Object.assign(new Error(details), { code, details, metadata: new Metadata() });
}
