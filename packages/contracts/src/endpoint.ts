import type { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Declarative description of one HTTP endpoint shared by backend and clients. */
export interface EndpointDef {
  method: HttpMethod;
  path: `/${string}`;
  /** `device` is the kiosk device token (`Authorization: Device <token>`), never a user token. */
  auth: 'public' | 'user' | 'device';
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  response: z.ZodType;
}

type Simplify<T> = { [K in keyof T]: T[K] };

type InputPart<E, K extends 'params' | 'query' | 'body'> =
  E extends Record<K, infer S extends z.ZodType>
    ? K extends 'query'
      ? { query?: z.input<S> }
      : Record<K, z.input<S>>
    : unknown;

/**
 * Request input of an endpoint; `params`, `query` and `body` exist only when the endpoint defines them.
 * `query` is always optional, `params` and `body` are required.
 */
export type EndpointInput<E extends EndpointDef> = Simplify<
  InputPart<E, 'params'> & InputPart<E, 'query'> & InputPart<E, 'body'>
>;

/** Parsed response type of an endpoint. */
export type EndpointOutput<E extends EndpointDef> = z.output<E['response']>;

/** Declares an endpoint while keeping its literal method, path and auth types for client inference. */
export function defineEndpoint<const E extends EndpointDef>(def: E): E {
  return def;
}

/** Recursive tree of endpoint definitions, e.g. the shape of `endpoints`. */
export type EndpointTree = { [K in string]: EndpointDef | EndpointTree };

function isEndpointDef(node: EndpointDef | EndpointTree): node is EndpointDef {
  return typeof node.method === 'string' && typeof node.path === 'string';
}

/** Flattens an endpoint tree of any nesting depth into a list of definitions. */
export function allEndpoints(tree: EndpointTree): EndpointDef[] {
  return Object.values(tree).flatMap((node) => (isEndpointDef(node) ? [node] : allEndpoints(node)));
}

/** Substitutes `:name` segments with URI-encoded values; throws when a value is missing or empty. */
export function buildPath(path: string, params: Record<string, string>): string {
  return path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined || value === '') throw new Error(`Missing path param: ${name}`);
    return encodeURIComponent(value);
  });
}
