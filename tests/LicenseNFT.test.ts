import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, listCV, principalCV, boolCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_EXPIRY = 101;
const ERR_ALREADY_ISSUED = 102;
const ERR_INVALID_LICENSE_ID = 103;
const ERR_TRANSFER_NOT_ALLOWED = 104;
const ERR_INVALID_METADATA = 105;
const ERR_INVALID_AUTHORITY = 106;
const ERR_MAX_LICENSES_EXCEEDED = 107;
const ERR_INVALID_STATUS = 108;
const ERR_INVALID_UPDATE = 109;
const ERR_INVALID_DOB = 110;

interface License {
  issuer: string;
  driver: string;
  expiry: number;
  issueDate: number;
  dob: number;
  licenseType: string;
  restrictions: string[];
  status: boolean;
}

interface LicenseMetadata {
  address: string;
  name: string;
  nationality: string;
}

interface LicenseUpdate {
  updatedAt: number;
  updater: string;
  oldStatus: boolean;
  newStatus: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class LicenseNFTMock {
  state: {
    lastId: number;
    maxLicenses: number;
    authorityContract: string | null;
    licenses: Map<number, License>;
    licenseMetadata: Map<number, LicenseMetadata>;
    licenseUpdates: Map<number, LicenseUpdate>;
  } = {
    lastId: 0,
    maxLicenses: 1000000,
    authorityContract: null,
    licenses: new Map(),
    licenseMetadata: new Map(),
    licenseUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
  authorities: Set<string> = new Set(["ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM"]);
  events: Array<{ event: string; [key: string]: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      lastId: 0,
      maxLicenses: 1000000,
      authorityContract: null,
      licenses: new Map(),
      licenseMetadata: new Map(),
      licenseUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    this.authorities = new Set(["ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM"]);
    this.events = [];
  }

  isAuthority(authority: string, caller: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(caller) };
  }

  setAuthorityContract(contract: string): Result<boolean> {
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    this.state.authorityContract = contract;
    return { ok: true, value: true };
  }

  issueLicense(
    driver: string,
    expiry: number,
    dob: number,
    licenseType: string,
    restrictions: string[],
    address: string,
    name: string,
    nationality: string
  ): Result<number> {
    if (this.state.lastId >= this.state.maxLicenses) {
      return { ok: false, value: ERR_MAX_LICENSES_EXCEEDED };
    }
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_INVALID_AUTHORITY };
    }
    if (!this.isAuthority(this.state.authorityContract, this.caller).value) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (expiry <= this.blockHeight) {
      return { ok: false, value: ERR_INVALID_EXPIRY };
    }
    if (dob <= 0 || this.blockHeight - dob > 150) {
      return { ok: false, value: ERR_INVALID_DOB };
    }
    if (!["standard", "commercial", "motorcycle"].includes(licenseType)) {
      return { ok: false, value: ERR_INVALID_METADATA };
    }
    if (restrictions.length > 5) {
      return { ok: false, value: ERR_INVALID_METADATA };
    }
    if (!address || !name || !nationality) {
      return { ok: false, value: ERR_INVALID_METADATA };
    }

    const id = this.state.lastId + 1;
    const license: License = {
      issuer: this.caller,
      driver,
      expiry,
      issueDate: this.blockHeight,
      dob,
      licenseType,
      restrictions,
      status: true,
    };
    const metadata: LicenseMetadata = { address, name, nationality };
    this.state.licenses.set(id, license);
    this.state.licenseMetadata.set(id, metadata);
    this.state.lastId = id;
    this.events.push({ event: "license-issued", id, driver });
    return { ok: true, value: id };
  }

  updateLicenseStatus(id: number, newStatus: boolean): Result<boolean> {
    const license = this.state.licenses.get(id);
    if (!license) {
      return { ok: false, value: ERR_INVALID_LICENSE_ID };
    }
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_INVALID_AUTHORITY };
    }
    if (!this.isAuthority(this.state.authorityContract, this.caller).value) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (license.status === newStatus) {
      return { ok: false, value: ERR_INVALID_UPDATE };
    }

    const updatedLicense: License = { ...license, status: newStatus };
    this.state.licenses.set(id, updatedLicense);
    this.state.licenseUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      oldStatus: license.status,
      newStatus,
    });
    this.events.push({ event: "status-updated", id, status: newStatus });
    return { ok: true, value: true };
  }

  getLicense(id: number): License | null {
    return this.state.licenses.get(id) || null;
  }

  getLicenseMetadata(id: number): LicenseMetadata | null {
    return this.state.licenseMetadata.get(id) || null;
  }

  getLicenseUpdate(id: number): LicenseUpdate | null {
    return this.state.licenseUpdates.get(id) || null;
  }

  getLastId(): Result<number> {
    return { ok: true, value: this.state.lastId };
  }

  isValidLicense(id: number): Result<boolean> {
    const license = this.state.licenses.get(id);
    if (!license) {
      return { ok: false, value: ERR_INVALID_LICENSE_ID };
    }
    return { ok: true, value: license.status && license.expiry > this.blockHeight };
  }

  transfer(_id: number, _sender: string, _recipient: string): Result<boolean> {
    return { ok: false, value: ERR_TRANSFER_NOT_ALLOWED };
  }
}

describe("LicenseNFT", () => {
  let contract: LicenseNFTMock;

  beforeEach(() => {
    contract = new LicenseNFTMock();
    contract.reset();
  });

  it("issues a license successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);

    const license = contract.getLicense(1);
    expect(license?.issuer).toBe("ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM");
    expect(license?.driver).toBe("ST3DRIVER");
    expect(license?.expiry).toBe(100);
    expect(license?.issueDate).toBe(0);
    expect(license?.dob).toBe(50);
    expect(license?.licenseType).toBe("standard");
    expect(license?.restrictions).toEqual(["glasses"]);
    expect(license?.status).toBe(true);

    const metadata = contract.getLicenseMetadata(1);
    expect(metadata?.address).toBe("123 Main St");
    expect(metadata?.name).toBe("John Doe");
    expect(metadata?.nationality).toBe("USA");

    expect(contract.events).toEqual([{ event: "license-issued", id: 1, driver: "ST3DRIVER" }]);
  });

  it("rejects license issuance without authority contract", () => {
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AUTHORITY);
  });

  it("rejects license issuance by unauthorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST3FAKE";
    contract.authorities = new Set();
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects invalid expiry", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.blockHeight = 100;
    const result = contract.issueLicense(
      "ST3DRIVER",
      50,
      30,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_EXPIRY);
  });

  it("rejects invalid date of birth", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      0,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DOB);
  });

  it("rejects invalid license type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "invalid",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("rejects too many restrictions", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["a", "b", "c", "d", "e", "f"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("rejects invalid metadata", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "",
      "John Doe",
      "USA"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("updates license status successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    const result = contract.updateLicenseStatus(1, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const license = contract.getLicense(1);
    expect(license?.status).toBe(false);

    const update = contract.getLicenseUpdate(1);
    expect(update?.updatedAt).toBe(0);
    expect(update?.updater).toBe("ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM");
    expect(update?.oldStatus).toBe(true);
    expect(update?.newStatus).toBe(false);

    expect(contract.events).toContainEqual({ event: "status-updated", id: 1, status: false });
  });

  it("rejects status update for non-existent license", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateLicenseStatus(99, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_LICENSE_ID);
  });

  it("rejects status update by unauthorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    contract.caller = "ST3FAKE";
    contract.authorities = new Set();
    const result = contract.updateLicenseStatus(1, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects same status update", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    const result = contract.updateLicenseStatus(1, true);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_UPDATE);
  });

  it("rejects transfer attempt", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.transfer(1, "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM", "ST2TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TRANSFER_NOT_ALLOWED);
  });

  it("returns correct last id", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    const result = contract.getLastId();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("checks license validity correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.issueLicense(
      "ST3DRIVER",
      100,
      50,
      "standard",
      ["glasses"],
      "123 Main St",
      "John Doe",
      "USA"
    );
    let result = contract.isValidLicense(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    contract.blockHeight = 150;
    result = contract.isValidLicense(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(false);

    contract.blockHeight = 50;
    contract.updateLicenseStatus(1, false);
    result = contract.isValidLicense(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(false);

    result = contract.isValidLicense(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_LICENSE_ID);
  });
});