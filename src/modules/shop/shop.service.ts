import { ErrorCode } from '#errors/error-codes';
import type { LicenseGrant, LicenseService, RequestMeta } from '#modules/license/license.service';
import type { ShopRepository } from './shop.repository';
import type { ShopSlotRequest } from './shop.types';

export class ShopService {
  readonly #licenses: LicenseService;
  readonly #repo: ShopRepository;

  constructor(deps: { licenses: LicenseService; repo: ShopRepository }) {
    this.#licenses = deps.licenses;
    this.#repo = deps.repo;
  }

  register(input: ShopSlotRequest, meta: RequestMeta): Promise<LicenseGrant> {
    const { deviceHash, shopHash } = input;
    return this.#licenses.changeOnDevice('shop_register', input, meta, async (tx, license) => {
      const isNewShop = !(await this.#repo.isUsed(tx, license.id, shopHash));
      if (isNewShop && (await this.#repo.countUsed(tx, license.id)) >= license.maxShops) {
        return ErrorCode.SHOP_LIMIT_REACHED;
      }
      await this.#repo.insertIfAbsent(tx, { licenseId: license.id, deviceHash, shopHash });
      return null;
    });
  }

  release(input: ShopSlotRequest, meta: RequestMeta): Promise<LicenseGrant> {
    const { deviceHash, shopHash } = input;
    return this.#licenses.changeOnDevice('shop_release', input, meta, async (tx, license) => {
      await this.#repo.delete(tx, { licenseId: license.id, deviceHash, shopHash });
      return null;
    });
  }
}
