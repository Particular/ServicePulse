import type QueueThroughputSummary from "@/resources/QueueThroughputSummary";

export interface LicensedEndpointDetails {
  endpoints: ApiEndpoint[];
  infrastructure_queues: ApiQueue[];
  excluded_queues: ApiQueue[];
  unassigned_queues: ApiQueue[];
  service_end_date: string;
  products: ApiProduct[];
  valid_id: boolean;
  is_amended: boolean;
}

export interface ApiEndpoint {
  client_id: string;
  name: string;
  classification: EndpointClassification;
  amended: boolean;
  endpoint_size: string;
  queues: ApiQueue[];
  exclude_throughput: ApiQueue[];
}

export interface ApiQueue {
  name_hash: string;
  scope_hash: string;
  original_location: string;
}

interface ApiProduct {
  product_code: string;
  monthly_throughput: number | null;
}

export enum EndpointClassification {
  Full = 0,
  SendOnly = 1,
}

export class Queue {
  nameHash: string;
  scopeHash: string;
  originalLocation?: string;
  details?: QueueThroughputSummary;

  constructor(nameHash: string, scopeHash: string, originalLocation?: string, details?: QueueThroughputSummary) {
    this.nameHash = nameHash;
    this.scopeHash = scopeHash;
    this.originalLocation = originalLocation ?? undefined;
    this.details = details;
  }

  matches(other: Queue | ApiQueue) {
    return "nameHash" in other
      ? this.nameHash === other.nameHash && ((!this.scopeHash && !other.scopeHash) || this.scopeHash === other.scopeHash)
      : this.nameHash === other.name_hash && ((!this.scopeHash && !other.scope_hash) || this.scopeHash === other.scope_hash);
  }
}

export class Endpoint {
  readonly clientId: string;
  name: string;
  queues: Queue[];
  excludeThroughput: Queue[];
  classification: EndpointClassification;
  readonly licensedSize: EndpointSize | null;
  readonly availableSizes: EndpointSize[];

  amended: boolean;

  constructor(clientId: string, name: string, queues: Queue[], excludeThroughput: Queue[], classification: EndpointClassification, amended: boolean, licensedSize: EndpointSize | null, availableSizes: EndpointSize[]) {
    this.clientId = clientId;
    this.name = name;
    this.queues = queues;
    this.excludeThroughput = excludeThroughput;
    this.classification = classification;
    this.amended = amended;
    this.licensedSize = licensedSize;
    this.availableSizes = availableSizes;
  }

  get totalAverageMonthlyThroughput() {
    return this.queues
      .filter((queue) => !this.excludeThroughput.includes(queue))
      .map((queue) => queue.details?.average_monthly_throughput ?? 0)
      .reduce((total, value) => total + value, 0);
  }

  get currentSize() {
    return this.availableSizes.find((size) => size.throughputMin <= this.totalAverageMonthlyThroughput && (size.throughputMax ?? Number.MAX_VALUE) > this.totalAverageMonthlyThroughput)!;
  }

  get matchesLicensedSize() {
    return this.licensedSize != null && this.licensedSize === this.currentSize;
  }
}

export class EndpointSize {
  readonly name: string;
  readonly throughputMin: number;
  readonly throughputMax: number | null;

  constructor(name: string, throughputMin: number, throughputMax: number | null) {
    this.name = name;
    this.throughputMin = throughputMin;
    this.throughputMax = throughputMax;
  }

  get throughputText() {
    switch (this.throughputMax) {
      case null:
        return "Unlimited";
      default:
        return `between ${this.throughputMin.toLocaleString()} and ${this.throughputMax.toLocaleString()} messages per month`;
    }
  }
}
