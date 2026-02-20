/**
 * @fileoverview GraphQL queries for object operations.
 * asMoveObject for Move objects; owner supports AddressOwner, Shared, Immutable, ObjectOwner.
 * @module transport/graphql/queries/object
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to fetch a single object by ID with all details. */
export const GET_OBJECT_QUERY = graphql(`
  query GetObject($objectId: SuiAddress!) {
    object(address: $objectId) {
      address
      version
      digest
      owner {
        ... on AddressOwner {
          address {
            address
          }
        }
        ... on Shared {
          initialSharedVersion
        }
        ... on Immutable {
          _
        }
        ... on ObjectOwner {
          address {
            address
          }
        }
      }
      previousTransaction {
        digest
      }
      storageRebate
      asMoveObject {
        contents {
          type {
            repr
          }
          json
        }
        hasPublicTransfer
      }
    }
  }
`);

/** Query to fetch multiple objects by IDs (batch). */
export const GET_OBJECTS_QUERY = graphql(`
  query GetObjects($ids: [SuiAddress!]!) {
    objects(filter: { objectIds: $ids }) {
      nodes {
        address
        version
        digest
        owner {
          ... on AddressOwner {
            address {
              address
            }
          }
          ... on Shared {
            initialSharedVersion
          }
          ... on Immutable {
            _
          }
          ... on ObjectOwner {
            address {
              address
            }
          }
        }
        previousTransaction {
          digest
        }
        storageRebate
        asMoveObject {
          contents {
            type {
              repr
            }
            json
          }
          hasPublicTransfer
        }
      }
    }
  }
`);

/** Query to fetch objects owned by an address. */
export const GET_OWNED_OBJECTS_QUERY = graphql(`
  query GetOwnedObjects($address: SuiAddress!, $filter: ObjectFilter, $first: Int, $after: String) {
    address(address: $address) {
      objects(filter: $filter, first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          address
          version
          digest
          owner {
            ... on AddressOwner {
              address {
                address
              }
            }
            ... on Shared {
              initialSharedVersion
            }
            ... on Immutable {
              _
            }
            ... on ObjectOwner {
              address {
                address
              }
            }
          }
          previousTransaction {
            digest
          }
          storageRebate
          asMoveObject {
            contents {
              type {
                repr
              }
              json
            }
            hasPublicTransfer
          }
        }
      }
    }
  }
`);

/** Query to fetch dynamic fields of an object. */
export const GET_DYNAMIC_FIELDS_QUERY = graphql(`
  query GetDynamicFields($parentId: SuiAddress!, $first: Int, $after: String) {
    object(address: $parentId) {
      dynamicFields(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name {
            json
            bcs
            type {
              repr
            }
            ... on MoveObject {
              address
              version
              digest
              contents {
                type {
                  repr
                }
              }
            }
          }
          value {
            json
            bcs
            type {
              repr
            }
            ... on MoveObject {
              address
              version
              digest
              contents {
                type {
                  repr
                }
              }
            }
          }
        }
      }
    }
  }
`);
