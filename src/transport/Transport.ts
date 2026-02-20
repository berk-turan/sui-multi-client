/**
 * @fileoverview Abstract base class for transport implementations.
 * GraphQLTransport and GrpcTransport extend this. Both must implement the same method signatures.
 * Return types are normalized so SuiMultiClient can use either transport interchangeably.
 * @module transport/Transport
 */

import type {
  SuiObjectDataOptions,
  SuiObjectResponse,
  PaginatedObjectsResponse,
  DynamicFieldPage,
  DynamicFieldName,
  SuiTransactionBlockResponse,
  SuiTransactionBlockResponseOptions,
  PaginatedTransactionResponse,
  TransactionFilter,
  PaginatedCoins,
  CoinMetadata,
  Checkpoint,
  PaginatedEvents,
  SuiEventFilter,
  EventId,
} from "@mysten/sui/client";
import { BalanceResponse } from "../types";

/** Filter options for getOwnedObjects */
export interface OwnedObjectsFilter {
  structType?: string;
  objectType?: string;
}

/** Parameters for getOwnedObjects */
export interface GetOwnedObjectsParams {
  owner: string;
  filter?: OwnedObjectsFilter;
  options?: SuiObjectDataOptions;
  cursor?: string;
  limit?: number;
}

/** Parameters for getDynamicFields */
export interface GetDynamicFieldsParams {
  parentId: string;
  cursor?: string;
  limit?: number;
}

/** Parameters for getDynamicFieldObject */
export interface GetDynamicFieldObjectParams {
  parentId: string;
  name: DynamicFieldName;
}

/** Parameters for getTransactionBlock */
export interface GetTransactionBlockParams {
  digest: string;
  options?: SuiTransactionBlockResponseOptions;
}

/** Parameters for multiGetTransactionBlocks */
export interface MultiGetTransactionBlocksParams {
  digests: string[];
  options?: SuiTransactionBlockResponseOptions;
}

/** Parameters for queryTransactionBlocks */
export interface QueryTransactionBlocksParams {
  filter?: TransactionFilter;
  options?: SuiTransactionBlockResponseOptions;
  cursor?: string;
  limit?: number;
  order?: "ascending" | "descending";
}

/** Parameters for executeTransactionBlock */
export interface ExecuteTransactionBlockTransportParams {
  transactionBlock: Uint8Array | string;
  signature: string | string[];
  options?: SuiTransactionBlockResponseOptions;
  requestType?: "WaitForEffectsCert" | "WaitForLocalExecution" | "WaitForTransactionCert";
}

/** Parameters for getCoins */
export interface GetCoinsParams {
  owner: string;
  coinType?: string;
  cursor?: string;
  limit?: number;
}

/** Parameters for getCheckpoint */
export interface GetCheckpointParams {
  id: string;
}

/** Parameters for queryEvents */
export interface QueryEventsParams {
  query: SuiEventFilter;
  cursor?: EventId | null;
  limit?: number | null;
  order?: "ascending" | "descending" | null;
}

/**
 * Abstract base class for Sui network transports.
 * @abstract
 */
export abstract class Transport {
  protected readonly endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = endpoint;
  }

  /** Gets the endpoint URL. */
  getEndpoint(): string {
    return this.endpoint;
  }

  /** Checks if the transport is available. */
  abstract isAvailable(): Promise<boolean>;

  /** Fetches balance for an address. */
  abstract getBalance(owner: string, coinType?: string): Promise<BalanceResponse | null>;

  /** Fetches all balances for an address. */
  abstract getAllBalances(owner: string): Promise<BalanceResponse[]>;

  /** Fetches an object by ID. */
  abstract getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse>;

  /** Fetches multiple objects by IDs. */
  abstract getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]>;

  /** Fetches objects owned by an address. */
  abstract getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse>;

  /** Lists dynamic fields of an object. */
  abstract getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage>;

  /** Fetches a specific dynamic field object. */
  abstract getDynamicFieldObject(params: GetDynamicFieldObjectParams): Promise<SuiObjectResponse>;

  /** Fetches a transaction block by digest. */
  abstract getTransactionBlock(params: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse | null>;

  /** Fetches multiple transaction blocks by digests. */
  abstract getTransactionBlocks(params: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]>;

  /** Queries transaction blocks with filters. */
  abstract queryTransactionBlocks(params: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse>;

  /** Executes a signed transaction block. */
  abstract executeTransactionBlock(params: ExecuteTransactionBlockTransportParams): Promise<SuiTransactionBlockResponse>;

  /** Gets the reference gas price for the network. */
  abstract getReferenceGasPrice(): Promise<bigint>;

  /** Gets all Coin objects owned by an address. */
  abstract getCoins(params: GetCoinsParams): Promise<PaginatedCoins>;

  /** Fetches CoinMetadata for a given coin type. */
  abstract getCoinMetadata(coinType: string): Promise<CoinMetadata | null>;

  /** Returns information about a given checkpoint. */
  abstract getCheckpoint(params: GetCheckpointParams): Promise<Checkpoint>;

  /** Queries events with filters. */
  abstract queryEvents(params: QueryEventsParams): Promise<PaginatedEvents>;
}
