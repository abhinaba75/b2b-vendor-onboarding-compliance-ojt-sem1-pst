/**
 * LocalDB Engine - Partitioned Local Storage Utility Class
 * Author: Abhinaba Das (Backend Logic, State & Firebase Lead)
 * Project: B2B Vendor Onboarding & Compliance Portal (PST_PD_116)
 * 
 * Manages partitioned namespaces:
 * 1. vendors_db       - Array of vendor profiles, compliance documents & review metadata
 * 2. audit_logs       - Chronological immutable event logs
 * 3. mock_api_cache   - Caches mock verification calls (EIN, Tax ID)
 * 4. system_settings  - Hard-coded Super Admin credentials per company, user accounts & requirement schemas
 */

(function (window) {
  'use strict';

  const STORAGE_PREFIX = 'tv_portal_';
  const PARTITIONS = {
    VENDORS: STORAGE_PREFIX + 'vendors_db',
    AUDIT_LOGS: STORAGE_PREFIX + 'audit_logs',
    MOCK_CACHE: STORAGE_PREFIX + 'mock_api_cache',
    SETTINGS: STORAGE_PREFIX + 'system_settings'
  };

  class LocalDBEngine {
    constructor() {
      this.initialized = false;
      this.init();
    }

    /**
     * Checks if environment is in Demo/Sandbox mode.
     * Defaults to true when uninitialized so evaluation & demo data are available immediately.
     */
    isDemoMode() {
      const mode = localStorage.getItem('tv_environment_mode');
      return mode ? mode === 'demo' : true;
    }

    /**
     * Switches environment mode between 'production' and 'demo'.
     * @param {'production'|'demo'} mode 
     */
    setEnvironmentMode(mode) {
      if (mode === 'demo') {
        localStorage.setItem('tv_environment_mode', 'demo');
        this.seedDemoState();
      } else {
        localStorage.setItem('tv_environment_mode', 'production');
        this.seedProductionInitialState();
      }

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('localdb:mode-changed', { detail: { mode: mode } }));
      }
      return mode;
    }

    /**
     * Repairs legacy pre-multi-company demo localStorage data or empty demo state.
     */
    repairDemoStateIfNeeded() {
      const vendors = this.getVendors();
      const users = this.getUsers();
      const companies = this.getCompanies();

      const hasDemoManager = users.some(u => (u.email || '').toLowerCase() === 'manager@trustvendor.com');
      if (!hasDemoManager || (vendors.length === 0 && users.length <= 1 && companies.length === 0)) {
        this.seedDemoState();
        return;
      }

      let settingsDirty = false;
      const settings = this.getSystemSettings();

      if (!Array.isArray(settings.companies) || settings.companies.length === 0) {
        settings.companies = [{
          id: 'cmp_tv_ops',
          name: 'TrustVendor Operations',
          ownerAdminUid: 'usr_admin_01',
          ownerAdminEmail: 'admin@trustvendor.com',
          status: 'APPROVED',
          createdAt: '2026-09-05T09:30:00.000Z',
          approvedAt: '2026-09-05T09:30:00.000Z'
        }];
        settingsDirty = true;
      }

      const demoEmailsNeedingComp = new Set([
        'admin@trustvendor.com',
        'manager@trustvendor.com',
        'vendor@apexlogistics.com',
        'newvendor@cloudscale.io',
        'vendor-desk@vanguard-ind.com',
        'billing@strattoncross.com',
        'sophia.manager@trustvendor.com'
      ]);

      const nextUsers = (settings.users || []).map(u => {
        if (demoEmailsNeedingComp.has((u.email || '').toLowerCase()) && !u.companyId) {
          settingsDirty = true;
          return {
            ...u,
            companyId: 'cmp_tv_ops',
            targetCompanyName: u.targetCompanyName || 'TrustVendor Operations'
          };
        }
        return u;
      });
      if (settingsDirty) {
        settings.users = nextUsers;
      }

      if (!settings.requirementSchemas || !settings.requirementSchemas.cmp_tv_ops) {
        settings.requirementSchemas = {
          ...(settings.requirementSchemas || {}),
          cmp_tv_ops: this.getRequirementSchema(null)
        };
        settingsDirty = true;
      }

      if (settingsDirty) {
        this.setPartition(PARTITIONS.SETTINGS, settings);
      }

      if (vendors.some(v => !v.companyId)) {
        const nextVendors = vendors.map(v => v.companyId ? v : {
          ...v,
          companyId: 'cmp_tv_ops',
          targetCompanyName: v.targetCompanyName || 'TrustVendor Operations'
        });
        this.saveVendors(nextVendors);
      }
    }

    /**
     * Initializes the partitioned LocalDB storage engine.
     * Defaults to demo mode on first open unless user explicitly switched to production mode.
     */
    init() {
      if (this.initialized) return;

      const currentMode = localStorage.getItem('tv_environment_mode');
      if (!currentMode) {
        localStorage.setItem('tv_environment_mode', 'demo');
        this.seedDemoState();
      } else if (!localStorage.getItem(PARTITIONS.SETTINGS)) {
        if (currentMode === 'demo') {
          this.seedDemoState();
        } else {
          this.seedProductionInitialState();
        }
      } else if (currentMode === 'demo') {
        this.repairDemoStateIfNeeded();
      }

      this.initialized = true;
      console.log(`✅ LocalDB Engine initialized in [${this.isDemoMode() ? 'DEMO' : 'PRODUCTION'}] mode with partitioned namespaces.`);
    }

    /**
     * Low-level partition reader
     * @param {string} partitionKey 
     * @param {any} fallback 
     * @returns {any}
     */
    getPartition(partitionKey, fallback = null) {
      try {
        const raw = localStorage.getItem(partitionKey);
        return raw ? JSON.parse(raw) : fallback;
      } catch (err) {
        console.error(`Error reading LocalDB partition [${partitionKey}]:`, err);
        return fallback;
      }
    }

    /**
     * Low-level partition writer
     * @param {string} partitionKey 
     * @param {any} data 
     */
    setPartition(partitionKey, data) {
      try {
        localStorage.setItem(partitionKey, JSON.stringify(data));
        return true;
      } catch (err) {
        console.error(`Error writing to LocalDB partition [${partitionKey}]:`, err);
        return false;
      }
    }

    /* =========================================================================
       1. VENDORS PARTITION (vendors_db)
       ========================================================================= */

    getVendors() {
      return this.getPartition(PARTITIONS.VENDORS, []);
    }

    getVendorsForCompany(companyId) {
      const vendors = this.getVendors();
      if (!companyId) return vendors;
      return vendors.filter(v => v.companyId === companyId);
    }

    saveVendors(vendors) {
      return this.setPartition(PARTITIONS.VENDORS, vendors);
    }

    getVendorById(vendorId) {
      const vendors = this.getVendors();
      return vendors.find(v => v.id === vendorId) || null;
    }

    getVendorByUserId(userId) {
      const vendors = this.getVendors();
      return vendors.find(v => v.userId === userId) || null;
    }

    saveVendor(vendor) {
      const vendors = this.getVendors();
      const existingIdx = vendors.findIndex(v => v.id === vendor.id);

      let savedRecord;
      if (existingIdx >= 0) {
        vendors[existingIdx] = { ...vendors[existingIdx], ...vendor, lastUpdated: new Date().toISOString() };
        savedRecord = vendors[existingIdx];
      } else {
        savedRecord = {
          ...vendor,
          id: vendor.id || `VEN-${Math.floor(1000 + Math.random() * 9000)}`,
          submissionDate: vendor.submissionDate || new Date().toISOString(),
          lastUpdated: new Date().toISOString()
        };
        vendors.unshift(savedRecord);
      }

      this.saveVendors(vendors);
      return savedRecord;
    }

    updateVendor(vendorId, updates) {
      const vendors = this.getVendors();
      const idx = vendors.findIndex(v => v.id === vendorId);
      if (idx === -1) return null;

      vendors[idx] = { ...vendors[idx], ...updates, lastUpdated: new Date().toISOString() };
      this.saveVendors(vendors);
      return vendors[idx];
    }

    deleteVendor(vendorId) {
      const vendors = this.getVendors().filter(v => v.id !== vendorId);
      this.saveVendors(vendors);
      return true;
    }

    /* =========================================================================
       2. AUDIT LOGS PARTITION (audit_logs)
       ========================================================================= */

    getAuditLogs() {
      return this.getPartition(PARTITIONS.AUDIT_LOGS, []);
    }

    /**
     * Appends an uneditable chronological log entry
     * @param {string} actor User display name or email
     * @param {string} role User role (superadmin, admin, manager, vendor)
     * @param {string} action Description of action performed
     * @param {string} targetId Target ID (e.g. VEN-4821 or user UID)
     * @param {object} details Additional metadata or diff
     */
    addAuditLog(actor, role, action, targetId, details = {}) {
      const logs = this.getAuditLogs();
      let resolvedCompanyId = details && details.companyId ? details.companyId : null;
      if (!resolvedCompanyId && actor && String(actor).includes('@')) {
        const actorUser = this.getUserByEmail(actor);
        if (actorUser && actorUser.companyId) resolvedCompanyId = actorUser.companyId;
      }
      if (!resolvedCompanyId && targetId) {
        const targetUser = this.getUserById(targetId);
        if (targetUser && targetUser.companyId) {
          resolvedCompanyId = targetUser.companyId;
        } else {
          const targetVendor = this.getVendorById(targetId);
          if (targetVendor && targetVendor.companyId) resolvedCompanyId = targetVendor.companyId;
        }
      }

      const newEntry = {
        id: 'LOG-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
        timestamp: new Date().toISOString(),
        actor: actor || 'System',
        role: role || 'system',
        action: action,
        targetId: targetId || 'N/A',
        companyId: resolvedCompanyId,
        details: details
      };

      logs.unshift(newEntry);
      // Quota-safe limit: keep up to 500 recent audit entries
      if (logs.length > 500) logs.pop();
      this.setPartition(PARTITIONS.AUDIT_LOGS, logs);

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('audit:new-entry', { detail: newEntry }));
      }
      return newEntry;
    }

    /* =========================================================================
       3. MOCK API CACHE PARTITION (mock_api_cache)
       ========================================================================= */

    getMockCache(key) {
      const cache = this.getPartition(PARTITIONS.MOCK_CACHE, {});
      return cache[key] || null;
    }

    setMockCache(key, value) {
      const cache = this.getPartition(PARTITIONS.MOCK_CACHE, {});
      cache[key] = {
        data: value,
        cachedAt: new Date().toISOString()
      };
      this.setPartition(PARTITIONS.MOCK_CACHE, cache);
    }

    /* =========================================================================
       4. SYSTEM SETTINGS & AUTH USERS PARTITION (system_settings)
       ========================================================================= */

    getSystemSettings() {
      const defaults = {
        companyName: 'TrustVendor Global Inc.',
        expiryWarningDays: 30,
        enforceExpiredCascade: true,
        maxFileSizeMB: 5,
        enableExpiryToasts: true,
        toastDelayMs: 4500
      };
      return { ...defaults, ...this.getPartition(PARTITIONS.SETTINGS, {}) };
    }

    updateSystemSettings(updates) {
      const current = this.getSystemSettings();
      const updated = { ...current, ...updates, updatedAt: new Date().toISOString() };
      this.setPartition(PARTITIONS.SETTINGS, updated);
      return updated;
    }

    getUsers() {
      const settings = this.getSystemSettings();
      return settings.users || [];
    }

    saveUsers(users) {
      return this.updateSystemSettings({ users: users });
    }

    getUserById(uid) {
      const users = this.getUsers();
      return users.find(u => u.uid === uid) || null;
    }

    getUserByEmail(email) {
      if (!email) return null;
      const users = this.getUsers();
      return users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
    }

    saveUser(user) {
      const users = this.getUsers();
      const idx = users.findIndex(u => u.uid === user.uid || (u.email && u.email.toLowerCase() === (user.email || '').toLowerCase()));

      if (idx >= 0) {
        users[idx] = { ...users[idx], ...user, updatedAt: new Date().toISOString() };
      } else {
        users.push({
          ...user,
          uid: user.uid || 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      }

      this.saveUsers(users);
      return user;
    }

    updateUser(uid, updates) {
      const users = this.getUsers();
      const idx = users.findIndex(u => u.uid === uid);
      if (idx === -1) return null;

      users[idx] = { ...users[idx], ...updates, updatedAt: new Date().toISOString() };
      this.saveUsers(users);
      return users[idx];
    }

    deleteUser(uid) {
      const users = this.getUsers();
      const target = users.find(u => u.uid === uid) || null;
      if (!target) return false;
      const remaining = users.filter(u => u.uid !== uid);
      this.saveUsers(remaining);
      return target;
    }

    /* =========================================================================
       4B. COMPANIES REGISTRY (Auto-created upon Operations Admin approval)
       ========================================================================= */

    getCompanies() {
      const settings = this.getSystemSettings();
      return settings.companies || [];
    }

    saveCompanies(companies) {
      return this.updateSystemSettings({ companies });
    }

    getApprovedCompanies() {
      return this.getCompanies()
        .filter(c => c.status === 'APPROVED')
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    getCompanyById(companyId) {
      if (!companyId) return null;
      return this.getCompanies().find(c => c.id === companyId) || null;
    }

    getCompanyByName(name) {
      if (!name) return null;
      const clean = String(name).trim().toLowerCase();
      return this.getCompanies().find(c => (c.name || '').trim().toLowerCase() === clean) || null;
    }

    getCompanyByAdminUid(adminUid) {
      if (!adminUid) return null;
      return this.getCompanies().find(c => c.ownerAdminUid === adminUid) || null;
    }

    saveCompany(company) {
      const companies = this.getCompanies();
      const idx = companies.findIndex(c => c.id === company.id);
      if (idx >= 0) {
        companies[idx] = { ...companies[idx], ...company, updatedAt: new Date().toISOString() };
      } else {
        companies.push({
          ...company,
          id: company.id || ('cmp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4)),
          createdAt: company.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      }
      this.saveCompanies(companies);
      return companies[idx >= 0 ? idx : companies.length - 1];
    }

    updateCompany(companyId, updates) {
      const companies = this.getCompanies();
      const idx = companies.findIndex(c => c.id === companyId);
      if (idx === -1) return null;
      companies[idx] = { ...companies[idx], ...updates, updatedAt: new Date().toISOString() };
      this.saveCompanies(companies);
      return companies[idx];
    }

    deleteCompany(companyId) {
      const companies = this.getCompanies().filter(c => c.id !== companyId);
      this.saveCompanies(companies);
      return true;
    }

    /**
     * Retrieves Manager-configured compliance requirements schema (scoped by companyId if provided)
     */
    getRequirementSchema(companyId = null) {
      const settings = this.getSystemSettings();
      const perCompanyMap = settings.requirementSchemas || {};
      if (companyId && perCompanyMap[companyId]) {
        return perCompanyMap[companyId];
      }
      return settings.requirementSchema || {
        requiredDocCount: 3,
        submissionDeadline: this.getDefaultDeadlineDate(14),
        customDocumentTypes: [
          { id: 'w9_form', title: 'IRS Form W-9 / Taxpayer Identification', mandatory: true, description: 'Signed and dated within the current tax year.' },
          { id: 'cert_insurance', title: 'Commercial General / Carrier Liability Insurance ($1M)', mandatory: true, description: 'Certificate of Insurance with designated corporate entity.' },
          { id: 'signed_nda', title: 'Corporate Non-Disclosure Agreement (Mutual NDA)', mandatory: true, description: 'Executed bilateral non-disclosure agreement.' },
          { id: 'quality_safety_cert', title: 'Quality & Regulatory Certificate (ISO 9001 / SOC 2 / DOT)', mandatory: false, description: 'Operational compliance and audit report.' }
        ]
      };
    }

    /**
     * Persists Manager-configured compliance requirement schema (scoped by companyId)
     */
    saveRequirementSchema(schema, companyId = null) {
      const settings = this.getSystemSettings();
      let updatedSettings;
      if (companyId) {
        const map = { ...(settings.requirementSchemas || {}), [companyId]: schema };
        updatedSettings = this.updateSystemSettings({ requirementSchemas: map });
      } else {
        updatedSettings = this.updateSystemSettings({ requirementSchema: schema });
      }
      this.addAuditLog('Procurement Manager', 'manager', 'Updated Compliance Requirement Schema', 'SCHEMA', {
        docCount: schema.requiredDocCount,
        deadline: schema.submissionDeadline,
        companyId: companyId || null
      });
      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('manager:requirements-updated', { detail: { schema, companyId } }));
      }
      return companyId ? updatedSettings.requirementSchemas[companyId] : updatedSettings.requirementSchema;
    }

    getDefaultDeadlineDate(daysAhead = 14) {
      const d = new Date();
      d.setDate(d.getDate() + daysAhead);
      return d.toLocaleDateString('en-CA');
    }

    /* =========================================================================
       5. JSON STATE IMPORT & EXPORT PORTABILITY
       ========================================================================= */

    /**
     * Exports full database state across all partitions as a JSON string
     * @returns {string} JSON formatted state
     */
    exportStateJSON() {
      const fullState = {
        meta: {
          app: 'TrustVendor B2B Vendor Onboarding & Compliance Portal',
          id: 'PST_PD_116',
          exportTimestamp: new Date().toISOString(),
          version: '1.2.0',
          engineer: 'Abhinaba Das'
        },
        partitions: {
          vendors_db: this.getVendors(),
          audit_logs: this.getAuditLogs(),
          mock_api_cache: this.getPartition(PARTITIONS.MOCK_CACHE, {}),
          system_settings: this.getSystemSettings()
        }
      };

      return JSON.stringify(fullState, null, 2);
    }

    /**
     * Triggers client browser file download of LocalDB state JSON
     */
    downloadStateExportFile() {
      const jsonStr = this.exportStateJSON();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      a.href = url;
      a.download = `trustvendor_localdb_state_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.addAuditLog('System Admin', 'system', 'Exported LocalDB State JSON', 'DATABASE');
    }

    /**
     * Imports and validates a JSON state backup, replacing partitioned localStorage
     * @param {string|object} jsonData 
     * @returns {boolean}
     */
    importStateJSON(jsonData) {
      try {
        const stateObj = typeof jsonData === 'string' ? JSON.parse(jsonData) : jsonData;

        if (!stateObj.partitions) {
          throw new Error('Invalid LocalDB backup format: Missing partitions object.');
        }

        const { vendors_db, audit_logs, mock_api_cache, system_settings } = stateObj.partitions;

        if (vendors_db) this.setPartition(PARTITIONS.VENDORS, vendors_db);
        if (audit_logs) this.setPartition(PARTITIONS.AUDIT_LOGS, audit_logs);
        if (mock_api_cache) this.setPartition(PARTITIONS.MOCK_CACHE, mock_api_cache);
        if (system_settings) this.setPartition(PARTITIONS.SETTINGS, system_settings);

        this.addAuditLog('System Admin', 'system', 'Imported LocalDB State JSON', 'DATABASE', {
          recordsImported: (vendors_db || []).length
        });

        if (typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('localdb:state-imported', { detail: stateObj }));
        }
        return true;
      } catch (err) {
        console.error('Failed to import LocalDB state:', err);
        return false;
      }
    }

    /**
     * Resets database to factory seed data
     */
    resetToDefault() {
      localStorage.removeItem(PARTITIONS.VENDORS);
      localStorage.removeItem(PARTITIONS.AUDIT_LOGS);
      localStorage.removeItem(PARTITIONS.MOCK_CACHE);
      localStorage.removeItem(PARTITIONS.SETTINGS);
      this.seedInitialState();
      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('localdb:state-imported'));
      }
    }

    /* =========================================================================
       6. INITIAL STATE SEEDING (PRODUCTION VS DEMO / SANDBOX)
       ========================================================================= */

    /**
     * Seeds initial state based on active environment mode.
     */
    seedInitialState() {
      if (this.isDemoMode()) {
        this.seedDemoState();
      } else {
        this.seedProductionInitialState();
      }
    }

    /**
     * Seeds clean enterprise production state (zero mock vendors, zero mock users except Root Super Admin)
     */
    seedProductionInitialState() {
      console.log('🏭 Seeding clean enterprise production state into LocalDB storage...');

      // 1. Root Super Admin Account only
      const productionUsers = [
        {
          uid: 'usr_superadmin_01',
          name: 'Global Enterprise Root Super Admin',
          email: 'superadmin@trustvendor.com',
          password: 'SuperAdmin2026!',
          role: 'superadmin',
          status: 'APPROVED',
          company: 'TrustVendor Global Corp',
          assignedApprover: null,
          createdAt: new Date().toISOString()
        }
      ];

      const productionSettings = {
        companyName: 'TrustVendor Global Inc.',
        industry: 'Supply Chain & Procurement',
        trackId: 'PST_PD_116',
        batchLevel: '2026 Level 2 (Core)',
        hardcodedSuperAdmin: {
          email: 'superadmin@trustvendor.com',
          password: 'SuperAdmin2026!',
          company: 'TrustVendor Global Corp'
        },
        requirementSchema: {
          requiredDocCount: 3,
          submissionDeadline: this.getDefaultDeadlineDate(14),
          customDocumentTypes: [
            { id: 'w9_form', title: 'IRS Form W-9 / Taxpayer Identification', mandatory: true, description: 'Signed and dated within current tax year.' },
            { id: 'cert_insurance', title: 'Commercial General / Carrier Liability Insurance ($1M)', mandatory: true, description: 'Certificate of Insurance with designated corporate entity.' },
            { id: 'signed_nda', title: 'Corporate Non-Disclosure Agreement (Mutual NDA)', mandatory: true, description: 'Executed bilateral non-disclosure agreement.' },
            { id: 'quality_safety_cert', title: 'Quality & Regulatory Certificate (ISO 9001 / SOC 2 / DOT)', mandatory: false, description: 'Operational compliance and audit report.' }
          ]
        },
        users: productionUsers,
        companies: [],
        requirementSchemas: {},
        systemVersion: '1.2.0',
        environmentMode: 'production',
        expiryWarningDays: 30,
        enforceExpiredCascade: true,
        maxFileSizeMB: 5,
        enableExpiryToasts: true,
        toastDelayMs: 4500,
        seededAt: new Date().toISOString()
      };

      this.setPartition(PARTITIONS.SETTINGS, productionSettings);

      // 2. Production Vendors DB (Empty array for genuine enterprise use)
      this.setPartition(PARTITIONS.VENDORS, []);

      // 3. Initial Production Audit Trail
      const productionAuditLogs = [
        {
          id: 'LOG-PROD-001',
          timestamp: new Date().toISOString(),
          actor: 'System Authority',
          role: 'superadmin',
          action: 'Production Environment Initialized',
          targetId: 'SYSTEM',
          details: { mode: 'Production Clean', message: 'Clean production state initialized with empty vendor database.' }
        }
      ];
      this.setPartition(PARTITIONS.AUDIT_LOGS, productionAuditLogs);

      // 4. Production Mock API Cache (Empty)
      this.setPartition(PARTITIONS.MOCK_CACHE, {});
    }

    /**
     * Seeds sandbox demo state (mock vendors, demo personas, sample compliance dossiers)
     */
    seedDemoState() {
      console.log('🧪 Seeding Sandbox / Demo state into partitioned LocalDB storage...');

      // 1. System Settings & 4-Tier Chain of Command User Accounts
      const initialUsers = [
        // 1. Super Admin (Pre-set hardcoded company credentials)
        {
          uid: 'usr_superadmin_01',
          name: 'Global Enterprise Root Super Admin',
          email: 'superadmin@trustvendor.com',
          password: 'SuperAdmin2026!',
          role: 'superadmin',
          status: 'APPROVED',
          company: 'TrustVendor Global Corp',
          assignedApprover: null,
          createdAt: '2026-09-01T08:00:00.000Z'
        },
        // 2. Admin (Pre-set active Admin -> owns cmp_tv_ops)
        {
          uid: 'usr_admin_01',
          name: 'Eleanor Vance',
          email: 'admin@trustvendor.com',
          password: 'Admin2026!',
          role: 'admin',
          status: 'APPROVED',
          company: 'TrustVendor Operations',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          assignedApprover: 'superadmin@trustvendor.com',
          assignedApproverEmail: 'superadmin@trustvendor.com',
          assignedApproverRole: 'superadmin',
          createdAt: '2026-09-05T09:30:00.000Z'
        },
        // 3. Procurement Manager (Pre-set active Manager -> belongs to cmp_tv_ops)
        {
          uid: 'usr_manager_01',
          name: 'Mohd. Maaz Khan',
          email: 'manager@trustvendor.com',
          password: 'Manager2026!',
          role: 'manager',
          status: 'APPROVED',
          company: 'TrustVendor Operations',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          assignedApprover: 'admin@trustvendor.com',
          assignedApproverEmail: 'admin@trustvendor.com',
          assignedApproverRole: 'admin',
          createdAt: '2026-09-10T11:00:00.000Z'
        },
        // 4. External Vendor (Approved Vendor under cmp_tv_ops)
        {
          uid: 'usr_vendor_apex',
          name: 'Marcus Brody',
          email: 'vendor@apexlogistics.com',
          password: 'Vendor2026!',
          role: 'vendor',
          status: 'APPROVED',
          company: 'Apex Global Logistics Inc.',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          category: 'Logistics / Freight',
          vendorId: 'VEN-4821',
          assignedApprover: 'manager@trustvendor.com',
          assignedApproverEmail: 'manager@trustvendor.com',
          assignedApproverRole: 'manager',
          createdAt: '2026-09-15T10:00:00.000Z'
        },
        {
          uid: 'usr_vendor_vanguard',
          name: 'Thomas Keller',
          email: 'vendor-desk@vanguard-ind.com',
          password: 'Vendor2026!',
          role: 'vendor',
          status: 'APPROVED',
          company: 'Vanguard Industrial Supplies',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          category: 'Manufacturing / Raw Materials',
          vendorId: 'VEN-6204',
          assignedApprover: 'manager@trustvendor.com',
          assignedApproverEmail: 'manager@trustvendor.com',
          assignedApproverRole: 'manager',
          createdAt: '2026-08-01T09:15:00.000Z'
        },
        {
          uid: 'usr_vendor_stratton',
          name: 'Victoria Stratton',
          email: 'billing@strattoncross.com',
          password: 'Vendor2026!',
          role: 'vendor',
          status: 'APPROVED',
          company: 'Stratton & Cross Consulting LLP',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          category: 'Consulting / Professional Services',
          vendorId: 'VEN-7108',
          assignedApprover: 'manager@trustvendor.com',
          assignedApproverEmail: 'manager@trustvendor.com',
          assignedApproverRole: 'manager',
          createdAt: '2026-09-28T16:45:00.000Z'
        },
        // 5. External Vendor (Pending Approval under cmp_tv_ops)
        {
          uid: 'usr_vendor_cloudscale',
          name: 'David Chen',
          email: 'newvendor@cloudscale.io',
          password: 'Vendor2026!',
          role: 'vendor',
          status: 'PENDING_APPROVAL',
          company: 'CloudScale Technologies LLC',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          category: 'IT / Cloud Services',
          vendorId: 'VEN-5912',
          assignedApprover: 'manager@trustvendor.com',
          assignedApproverEmail: 'manager@trustvendor.com',
          assignedApproverRole: 'manager',
          createdAt: '2026-10-20T14:30:00.000Z'
        },
        // 6. Admin (Pending Approval - approving creates 'TrustVendor EMEA Hub' company!)
        {
          uid: 'usr_admin_pending',
          name: 'Robert Hastings',
          email: 'robert.admin@trustvendor.com',
          password: 'Admin2026!',
          role: 'admin',
          status: 'PENDING_APPROVAL',
          company: 'TrustVendor EMEA Hub',
          companyId: null,
          assignedApprover: 'superadmin@trustvendor.com',
          assignedApproverEmail: 'superadmin@trustvendor.com',
          assignedApproverRole: 'superadmin',
          createdAt: '2026-10-22T08:15:00.000Z'
        },
        // 7. Manager (Pending Approval under cmp_tv_ops)
        {
          uid: 'usr_mgr_pending',
          name: 'Sophia Patel',
          email: 'sophia.manager@trustvendor.com',
          password: 'Manager2026!',
          role: 'manager',
          status: 'PENDING_APPROVAL',
          company: 'TrustVendor Operations',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          assignedApprover: 'admin@trustvendor.com',
          assignedApproverEmail: 'admin@trustvendor.com',
          assignedApproverRole: 'admin',
          createdAt: '2026-10-23T11:20:00.000Z'
        }
      ];

      const initialCompanies = [
        {
          id: 'cmp_tv_ops',
          name: 'TrustVendor Operations',
          ownerAdminUid: 'usr_admin_01',
          ownerAdminEmail: 'admin@trustvendor.com',
          status: 'APPROVED',
          createdAt: '2026-09-05T09:30:00.000Z',
          approvedAt: '2026-09-05T09:30:00.000Z'
        }
      ];

      const defaultSchema = {
        requiredDocCount: 3,
        submissionDeadline: this.getDefaultDeadlineDate(14),
        customDocumentTypes: [
          { id: 'w9_form', title: 'IRS Form W-9 / Taxpayer Identification', mandatory: true, description: 'Signed and dated within current tax year.' },
          { id: 'cert_insurance', title: 'Commercial General / Carrier Liability Insurance ($1M)', mandatory: true, description: 'Certificate of Insurance with designated corporate entity.' },
          { id: 'signed_nda', title: 'Corporate Non-Disclosure Agreement (Mutual NDA)', mandatory: true, description: 'Executed bilateral non-disclosure agreement.' },
          { id: 'quality_safety_cert', title: 'Quality & Regulatory Certificate (ISO 9001 / SOC 2 / DOT)', mandatory: false, description: 'Operational compliance and audit report.' }
        ]
      };

      const initialSettings = {
        companyName: 'TrustVendor Global Inc.',
        industry: 'Supply Chain & Procurement',
        trackId: 'PST_PD_116',
        batchLevel: '2026 Level 2 (Core)',
        hardcodedSuperAdmin: {
          email: 'superadmin@trustvendor.com',
          password: 'SuperAdmin2026!',
          company: 'TrustVendor Global Corp'
        },
        companies: initialCompanies,
        requirementSchema: defaultSchema,
        requirementSchemas: {
          cmp_tv_ops: defaultSchema
        },
        users: initialUsers,
        systemVersion: '1.2.0',
        expiryWarningDays: 30,
        enforceExpiredCascade: true,
        maxFileSizeMB: 5,
        enableExpiryToasts: true,
        toastDelayMs: 4500,
        seededAt: new Date().toISOString()
      };

      this.setPartition(PARTITIONS.SETTINGS, initialSettings);

      // 2. Vendors DB
      const initialVendors = [
        {
          id: 'VEN-4821',
          userId: 'usr_vendor_apex',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          name: 'Apex Global Logistics Inc.',
          dba: 'Apex Freightways',
          category: 'Logistics / Freight',
          ein: '12-3456789',
          email: 'vendor@apexlogistics.com',
          phone: '+1 (555) 234-5678',
          address: '1420 Freight Parkway, Chicago, IL 60607',
          status: 'Approved',
          tier: 'Tier 3',
          assignedManager: 'manager@trustvendor.com',
          submissionDate: '2026-09-15T10:00:00.000Z',
          bankName: 'JPMorgan Chase Bank',
          routingNumber: '122105155',
          accountNumber: '**** **** 4812',
          paymentTerms: 'Net 30',
          signatory: 'Marcus Brody',
          progressPercent: 100,
          docs: [
            { docId: 'w9_form', docName: 'W9_Tax_Form_2026.pdf', size: '245.2 KB', expDate: '2027-01-01', importance: 'High', docStatus: 'Approved' },
            { docId: 'cert_insurance', docName: 'COI_Carrier_Liability.pdf', size: '1.2 MB', expDate: '2026-12-15', importance: 'High', docStatus: 'Approved' },
            { docId: 'signed_nda', docName: 'Mutual_NDA_Executed.pdf', size: '380.0 KB', expDate: '2028-09-15', importance: 'Medium', docStatus: 'Approved' },
            { docId: 'quality_safety_cert', docName: 'DOT_Satisfactory_Rating.pdf', size: '480.0 KB', expDate: '2027-03-30', importance: 'Medium', docStatus: 'Approved' }
          ]
        },
        {
          id: 'VEN-5912',
          userId: 'usr_vendor_cloudscale',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          name: 'CloudScale Technologies LLC',
          dba: 'CloudScale DevOps',
          category: 'IT / Cloud Services',
          ein: '98-7654321',
          email: 'newvendor@cloudscale.io',
          phone: '+1 (555) 876-5432',
          address: '400 Silicon Valley Way, San Jose, CA 95113',
          status: 'Pending Review',
          tier: 'Tier 2',
          assignedManager: 'manager@trustvendor.com',
          submissionDate: '2026-10-18T14:30:00.000Z',
          bankName: 'Silicon Valley Bank',
          routingNumber: '121140399',
          accountNumber: '**** **** 9021',
          paymentTerms: 'Net 45',
          signatory: 'David Chen',
          progressPercent: 100,
          docs: [
            { docId: 'w9_form', docName: 'IRS_W9_Signed.pdf', size: '310.5 KB', expDate: '2026-12-31', importance: 'High', docStatus: 'Pending Review' },
            { docId: 'cert_insurance', docName: 'Cyber_Liability_2M.pdf', size: '1.1 MB', expDate: '2026-11-20', importance: 'High', docStatus: 'Pending Review' },
            { docId: 'signed_nda', docName: 'Executed_NDA.pdf', size: '410.0 KB', expDate: '2027-10-18', importance: 'Medium', docStatus: 'Pending Review' }
          ]
        },
        {
          id: 'VEN-6204',
          userId: 'usr_vendor_vanguard',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          name: 'Vanguard Industrial Supplies',
          dba: 'Vanguard Steel Works',
          category: 'Manufacturing / Raw Materials',
          ein: '45-6789123',
          email: 'vendor-desk@vanguard-ind.com',
          phone: '+1 (555) 456-7890',
          address: '880 Foundry Road, Cleveland, OH 44114',
          status: 'Blocked',
          tier: 'Tier 1',
          assignedManager: 'manager@trustvendor.com',
          submissionDate: '2026-08-01T09:15:00.000Z',
          bankName: 'PNC Bank',
          routingNumber: '041000124',
          accountNumber: '**** **** 1290',
          paymentTerms: 'Net 60',
          signatory: 'Thomas Keller',
          progressPercent: 100,
          docs: [
            { docId: 'w9_form', docName: 'W9_Vanguard.pdf', size: '180.4 KB', expDate: '2026-09-01', importance: 'High', docStatus: 'Expired' },
            { docId: 'cert_insurance', docName: 'General_Liability_COI.pdf', size: '520.3 KB', expDate: '2026-10-10', importance: 'High', docStatus: 'Expired' },
            { docId: 'quality_safety_cert', docName: 'ISO9001_Certificate.pdf', size: '890.1 KB', expDate: '2027-06-30', importance: 'Medium', docStatus: 'Approved' }
          ]
        },
        {
          id: 'VEN-7108',
          userId: 'usr_vendor_stratton',
          companyId: 'cmp_tv_ops',
          targetCompanyName: 'TrustVendor Operations',
          name: 'Stratton & Cross Consulting LLP',
          dba: 'Stratton Cross Advisory',
          category: 'Consulting / Professional Services',
          ein: '33-4455667',
          email: 'billing@strattoncross.com',
          phone: '+1 (555) 345-6789',
          address: '750 3rd Avenue, New York, NY 10017',
          status: 'Approved',
          tier: 'Tier 3',
          assignedManager: 'manager@trustvendor.com',
          submissionDate: '2026-09-28T16:45:00.000Z',
          bankName: 'Citibank N.A.',
          routingNumber: '021000089',
          accountNumber: '**** **** 7733',
          paymentTerms: 'Net 30',
          signatory: 'Victoria Stratton',
          progressPercent: 100,
          docs: [
            { docId: 'w9_form', docName: 'W9_2026_Certified.pdf', size: '215.0 KB', expDate: '2027-04-15', importance: 'High', docStatus: 'Approved' },
            { docId: 'cert_insurance', docName: 'Professional_Indemnity_COI.pdf', size: '1.4 MB', expDate: '2027-08-30', importance: 'High', docStatus: 'Approved' },
            { docId: 'signed_nda', docName: 'Consulting_NDA.pdf', size: '290.0 KB', expDate: '2028-09-28', importance: 'Medium', docStatus: 'Approved' }
          ]
        }
      ];

      this.setPartition(PARTITIONS.VENDORS, initialVendors);

      // 3. Audit Logs
      const initialAuditLogs = [
        {
          id: 'LOG-001',
          timestamp: '2026-09-01T08:00:00.000Z',
          actor: 'superadmin@trustvendor.com',
          role: 'superadmin',
          action: 'System Initialized',
          targetId: 'SYSTEM',
          details: { message: 'LocalDB Partitioning and 4-tier chain of command seeded.' }
        },
        {
          id: 'LOG-002',
          timestamp: '2026-09-05T09:30:00.000Z',
          actor: 'superadmin@trustvendor.com',
          role: 'superadmin',
          action: 'Approved Admin Account & Auto-Created Company "TrustVendor Operations"',
          targetId: 'usr_admin_01',
          companyId: 'cmp_tv_ops',
          details: { approvedUser: 'admin@trustvendor.com', role: 'admin', companyId: 'cmp_tv_ops' }
        },
        {
          id: 'LOG-003',
          timestamp: '2026-09-10T11:00:00.000Z',
          actor: 'admin@trustvendor.com',
          role: 'admin',
          action: 'Approved Procurement Manager',
          targetId: 'usr_manager_01',
          companyId: 'cmp_tv_ops',
          details: { approvedUser: 'manager@trustvendor.com', role: 'manager', companyId: 'cmp_tv_ops' }
        },
        {
          id: 'LOG-004',
          timestamp: '2026-09-15T10:15:00.000Z',
          actor: 'manager@trustvendor.com',
          role: 'manager',
          action: 'Approved Vendor Account',
          targetId: 'usr_vendor_apex',
          companyId: 'cmp_tv_ops',
          details: { company: 'Apex Global Logistics Inc.', vendorId: 'VEN-4821', companyId: 'cmp_tv_ops' }
        },
        {
          id: 'LOG-005',
          timestamp: '2026-10-18T14:35:00.000Z',
          actor: 'David Chen',
          role: 'vendor',
          action: 'Submitted Vendor Onboarding Dossier',
          targetId: 'VEN-5912',
          companyId: 'cmp_tv_ops',
          details: { status: 'Pending Review', documentCount: 3, companyId: 'cmp_tv_ops' }
        }
      ];

      this.setPartition(PARTITIONS.AUDIT_LOGS, initialAuditLogs);

      // 4. Mock API Cache
      const initialMockCache = {
        'ein:12-3456789': {
          data: { valid: true, businessName: 'Apex Global Logistics Inc.', status: 'Active', registry: 'IRS Business Master' },
          cachedAt: '2026-09-15T10:00:00.000Z'
        },
        'ein:98-7654321': {
          data: { valid: true, businessName: 'CloudScale Technologies LLC', status: 'Active', registry: 'California Secretary of State' },
          cachedAt: '2026-10-18T14:30:00.000Z'
        }
      };

      this.setPartition(PARTITIONS.MOCK_CACHE, initialMockCache);
    }
  }

  // Export globally as singleton
  window.LocalDB = new LocalDBEngine();

})(window);
