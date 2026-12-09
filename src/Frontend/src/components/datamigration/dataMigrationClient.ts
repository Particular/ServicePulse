import serviceControlClient from "@/components/serviceControlClient";
import type { ChangeCopiesFromRequest, MigrationCategoryAction, MigrationStartRequest, MigrationStatusResponse } from "@/resources/DataMigration";

class DataMigrationClient {
  public async getStatus() {
    const [, data] = await serviceControlClient.fetchTypedFromServiceControl<MigrationStatusResponse>("migration");
    return data;
  }

  public categoryAction(categoryId: string, action: MigrationCategoryAction, request: MigrationStartRequest | null = null) {
    return serviceControlClient.postToServiceControl(`${categoryRoute(categoryId)}/${action}`, request);
  }

  public cancel() {
    return serviceControlClient.postToServiceControl("migration/cancel");
  }

  public acknowledge() {
    return serviceControlClient.postToServiceControl("migration/acknowledge");
  }

  public changeCopiesFrom(categoryId: string, request: ChangeCopiesFromRequest) {
    return serviceControlClient.putToServiceControl(`${categoryRoute(categoryId)}/copies-from`, request);
  }
}

function categoryRoute(categoryId: string) {
  return `migration/categories/${encodeURIComponent(categoryId)}`;
}

export default new DataMigrationClient();
