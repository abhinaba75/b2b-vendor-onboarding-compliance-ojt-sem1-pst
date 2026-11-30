/**
 * Hybrid Authentication Controller & 4-Tier Chain of Command Service
 * Author: Abhinaba Das (Backend Logic, State & Firebase Lead)
 * Project: B2B Vendor Onboarding & Compliance Portal (PST_PD_116)
 * 
 * Features:
 * 1. Hybrid Firebase Auth adapter (signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut)
 * 2. Hard-coded Super Admin credential interceptor (superadmin@trustvendor.com / SuperAdmin2026!)
 * 3. Hierarchical Approval Routing (Vendor -> Manager -> Admin -> Super Admin)
 * 4. Account Pending Approval state handling
 * 5. RBAC Session Guards & Access Control
 */

(function (window) {
  'use strict';

  const SESSION_USER_KEY = 'portal_active_user';
  const HARDCODED_SUPER_ADMIN = {
    email: 'superadmin@trustvendor.com',
    password: 'SuperAdmin2026!',
    role: 'superadmin',
    name: 'Global Enterprise Root Super Admin',
    company: 'TrustVendor Global Corp'
  };

  class HybridAuthController {
    constructor() {
      this.currentUser = null;
      this.authListeners = [];
      this.initSession();
    }

    /**
     * Restores active authenticated session from sessionStorage
     */
    initSession() {
      try {
        const stored = sessionStorage.getItem(SESSION_USER_KEY);
        if (stored) {
          const user = JSON.parse(stored);
          // Verify with LocalDB to get latest approval status and company scope
          const dbUser = window.LocalDB.getUserById(user.uid) || window.LocalDB.getUserByEmail(user.email);
          if (!dbUser && user.uid !== 'usr_superadmin_01') {
            sessionStorage.removeItem(SESSION_USER_KEY);
            sessionStorage.removeItem('portal_user_role');
            this.currentUser = null;
            return;
          }
          this.currentUser = dbUser || user;
          sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(this.currentUser));
          sessionStorage.setItem('portal_user_role', this.currentUser.role);
        }
      } catch (err) {
        console.warn('Failed to restore auth session:', err);
        sessionStorage.removeItem(SESSION_USER_KEY);
        sessionStorage.removeItem('portal_user_role');
        this.currentUser = null;
      }
    }

    /**
     * Reconciles active session after environment switches or JSON state imports.
     * @returns {boolean} true if a valid session remains active
     */
    syncSessionWithDatabase() {
      if (!this.currentUser) return false;
      const email = (this.currentUser.email || '').toLowerCase();
      const matched = window.LocalDB.getUserByEmail(email) || window.LocalDB.getUserById(this.currentUser.uid);

      if (matched) {
        this.currentUser = matched;
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(matched));
        sessionStorage.setItem('portal_user_role', matched.role);
        this.notifyAuthListeners();
        return true;
      }

      if (this.currentUser.uid === 'usr_superadmin_01') {
        this.notifyAuthListeners();
        return true;
      }

      this.signOut();
      return false;
    }

    /**
     * Subscribes to auth state changes
     * @param {function} callback 
     */
    onAuthStateChanged(callback) {
      if (typeof callback === 'function') {
        this.authListeners.push(callback);
        // Call immediately with current state
        callback(this.currentUser);
      }
      return () => {
        this.authListeners = this.authListeners.filter(cb => cb !== callback);
      };
    }

    notifyAuthListeners() {
      this.authListeners.forEach(cb => {
        try {
          cb(this.currentUser);
        } catch (e) {
          console.error('Error in auth state listener:', e);
        }
      });
    }

    getCurrentUser() {
      return this.currentUser;
    }

    isAuthenticated() {
      return !!this.currentUser;
    }

    isApproved() {
      return this.currentUser && this.currentUser.status === 'APPROVED';
    }

    /* =========================================================================
       1. HYBRID SIGN-IN WITH HARD-CODED SUPER ADMIN CREDENTIAL INTERCEPTOR
       ========================================================================= */

    /**
     * Hashes a password with SHA-256 via Web Crypto API (falls back to plaintext if unavailable).
     * @param {string} pw
     * @returns {Promise<string>}
     */
    async hashPassword(pw) {
      if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
        const encoded = new TextEncoder().encode(pw);
        const hash = await window.crypto.subtle.digest('SHA-256', encoded);
        return 'sha256:' + Array.from(new Uint8Array(hash))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
      }
      return pw;
    }

    /**
     * Signs in user with Email and Password
     * Includes Hard-Coded Super Admin Credential Interceptor
     * Runs completely offline via partitioned LocalDB identity engine
     * @param {string} email 
     * @param {string} password 
     * @returns {Promise<{ user: object, requiresApproval: boolean }>}
     */
    async signInWithEmailAndPassword(email, password) {
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPassword = (password || '').trim();

      if (!cleanEmail || !cleanPassword) {
        throw new Error('Email address and password are required.');
      }

      // 1. HARD-CODED SUPER ADMIN CREDENTIAL INTERCEPTOR
      if (cleanEmail === HARDCODED_SUPER_ADMIN.email.toLowerCase()) {
        if (cleanPassword === HARDCODED_SUPER_ADMIN.password) {
          console.log('⚡ Hard-Coded Super Admin Credential Interceptor Activated.');
          const superAdminUser = {
            uid: 'usr_superadmin_01',
            email: HARDCODED_SUPER_ADMIN.email,
            name: HARDCODED_SUPER_ADMIN.name,
            role: 'superadmin',
            status: 'APPROVED',
            company: HARDCODED_SUPER_ADMIN.company,
            lastLogin: new Date().toISOString()
          };

          window.LocalDB.saveUser(superAdminUser);
          window.LocalDB.addAuditLog(superAdminUser.email, 'superadmin', 'Super Admin Authenticated via Interceptor', superAdminUser.uid);

          this.currentUser = superAdminUser;
          sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(superAdminUser));
          sessionStorage.setItem('portal_user_role', 'superadmin');
          this.notifyAuthListeners();

          return { user: superAdminUser, requiresApproval: false };
        } else {
          throw new Error('Invalid credentials for Super Admin account.');
        }
      }

      // 2. Offline Firebase Identity Store lookup (partitioned LocalDB)
      const existingUser = window.LocalDB.getUserByEmail(cleanEmail);

      if (!existingUser) {
        throw new Error('No registered account found with this email address. Please sign up first.');
      }

      if (existingUser.password) {
        const hashedInput = await this.hashPassword(cleanPassword);
        const matchesPlain = existingUser.password === cleanPassword;
        const matchesHash = existingUser.password === hashedInput;
        if (!matchesPlain && !matchesHash) {
          throw new Error('Invalid password. Please check your credentials and try again.');
        }
      }

      if (existingUser.status === 'SUSPENDED') {
        throw new Error('This account has been suspended by administration. Contact your supervisor for reinstatement.');
      }

      // User exists and password matches
      existingUser.lastLogin = new Date().toISOString();
      window.LocalDB.updateUser(existingUser.uid, { lastLogin: existingUser.lastLogin });

      this.currentUser = existingUser;
      sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(existingUser));
      sessionStorage.setItem('portal_user_role', existingUser.role);

      window.LocalDB.addAuditLog(existingUser.email, existingUser.role, 'User Signed In', existingUser.uid, {
        status: existingUser.status
      });

      this.notifyAuthListeners();

      const requiresApproval = existingUser.status === 'PENDING_APPROVAL';
      return { user: existingUser, requiresApproval: requiresApproval };
    }

    /* =========================================================================
       2. SIGN-UP WITH HIERARCHICAL APPROVAL ROUTING
       ========================================================================= */

    /**
     * Registers a new account with Hierarchical Approval Routing
     * Hierarchy Chain:
     * - Admin -> routed to Super Admin
     * - Manager -> routed to Admin (fallback to Super Admin)
     * - Vendor -> routed to Manager (fallback to Admin / Super Admin)
     * 
     * @param {object} param0 { email, password, name, role, company, dba, category, phone }
     * @returns {Promise<object>} New user record with PENDING_APPROVAL status
     */
    async createUserWithEmailAndPassword({ email, password, name, role, company, targetCompanyId = '', dba = '', category = 'Logistics / Freight', phone = '' }) {
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPassword = (password || '').trim();
      const cleanBusinessName = (company || '').trim();

      if (!cleanEmail || !cleanPassword) {
        throw new Error('Email and password are required for registration.');
      }
      if (cleanPassword.length < 6) {
        throw new Error('Password must be at least 6 characters long.');
      }
      if (!role) {
        throw new Error('User role is required (admin, manager, or vendor).');
      }

      // Prevent duplicate registrations
      const existing = window.LocalDB.getUserByEmail(cleanEmail);
      if (existing) {
        throw new Error('An account with this email address already exists. Please sign in.');
      }

      // Block registering as superadmin directly
      if (role === 'superadmin') {
        throw new Error('Super Admin accounts are pre-set and cannot be registered via public signup.');
      }

      let resolvedCompanyId = null;
      let resolvedCompanyName = cleanBusinessName;
      let targetCompanyName = null;

      if (role === 'admin') {
        if (!cleanBusinessName) {
          throw new Error('Company Name is required for Operations Admin registration.');
        }
        const existingCompany = window.LocalDB.getCompanyByName(cleanBusinessName);
        if (existingCompany && existingCompany.status === 'APPROVED') {
          throw new Error(`Company "${cleanBusinessName}" is already registered and approved under another Operations Admin.`);
        }
        // Admin company stays pending until Super Admin approves the Ops Admin account
        resolvedCompanyId = null;
        resolvedCompanyName = cleanBusinessName;
      } else {
        const approvedCompanies = window.LocalDB.getApprovedCompanies();
        if (!approvedCompanies.length) {
          throw new Error('No approved companies are registered yet. A Super Admin must approve at least one Operations Admin first.');
        }

        const selectedComp = approvedCompanies.find(c => c.id === targetCompanyId);
        if (!selectedComp) {
          throw new Error('Please select a valid approved Company to register under.');
        }

        resolvedCompanyId = selectedComp.id;
        targetCompanyName = selectedComp.name;

        if (role === 'manager') {
          resolvedCompanyName = selectedComp.name;
        } else if (role === 'vendor') {
          if (!cleanBusinessName) {
            throw new Error('Your Vendor Business Name is required.');
          }
          resolvedCompanyName = cleanBusinessName;
        }
      }

      // HIERARCHICAL & COMPANY-SCOPED APPROVAL ROUTING
      const routing = this.resolveApprovalRouting(role, resolvedCompanyId);
      const newUid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
      const hashedPassword = await this.hashPassword(cleanPassword);

      const newUser = {
        uid: newUid,
        email: cleanEmail,
        password: hashedPassword,
        name: (name || '').trim() || cleanEmail.split('@')[0],
        role: role, // 'admin' | 'manager' | 'vendor'
        status: 'PENDING_APPROVAL', // Stage 1 Flag
        company: resolvedCompanyName,
        companyId: resolvedCompanyId,
        targetCompanyName: targetCompanyName,
        dba: dba,
        category: category,
        phone: phone,
        assignedApproverRole: routing.approverRole,
        assignedApproverEmail: routing.approverEmail,
        assignedApprover: routing.approverEmail,
        createdAt: new Date().toISOString()
      };

      // If user is a vendor, initialize matching vendor dossier stub in vendors_db scoped to targetCompanyId
      if (role === 'vendor') {
        const newVendorId = `VEN-${Math.floor(1000 + Math.random() * 9000)}`;
        newUser.vendorId = newVendorId;

        const vendorRecord = {
          id: newVendorId,
          userId: newUid,
          companyId: resolvedCompanyId,
          targetCompanyName: targetCompanyName,
          name: resolvedCompanyName || newUser.name,
          dba: dba || resolvedCompanyName,
          category: category,
          ein: '',
          email: cleanEmail,
          phone: phone,
          address: '',
          status: 'Pending Review', // Awaiting manager approval to unlock onboarding
          tier: 'Tier 2',
          assignedManager: routing.approverEmail,
          submissionDate: new Date().toISOString(),
          progressPercent: 0,
          docs: []
        };
        window.LocalDB.saveVendor(vendorRecord);
      }

      window.LocalDB.saveUser(newUser);

      window.LocalDB.addAuditLog(
        newUser.email,
        newUser.role,
        `Account Registered (Routed to ${routing.approverRole.toUpperCase()} for approval)`,
        newUid,
        { approver: routing.approverEmail, companyId: resolvedCompanyId, company: resolvedCompanyName, targetCompanyName }
      );

      this.currentUser = newUser;
      sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(newUser));
      sessionStorage.setItem('portal_user_role', newUser.role);
      this.notifyAuthListeners();

      return newUser;
    }

    /**
     * Resolves the hierarchical approval routing target strictly within target companyId
     * @param {'admin'|'manager'|'vendor'} role
     * @param {string|null} [companyId=null]
     * @returns {{ approverRole: string, approverEmail: string }}
     */
    resolveApprovalRouting(role, companyId = null) {
      const allUsers = window.LocalDB.getUsers();

      if (role === 'admin') {
        return {
          approverRole: 'superadmin',
          approverEmail: HARDCODED_SUPER_ADMIN.email
        };
      }

      if (role === 'manager') {
        const companyAdmin = companyId
          ? allUsers.find(u => u.role === 'admin' && u.status === 'APPROVED' && u.companyId === companyId)
          : allUsers.find(u => u.role === 'admin' && u.status === 'APPROVED');
        return {
          approverRole: companyAdmin ? 'admin' : 'superadmin',
          approverEmail: companyAdmin ? companyAdmin.email : HARDCODED_SUPER_ADMIN.email
        };
      }

      if (role === 'vendor') {
        const companyManager = companyId
          ? allUsers.find(u => u.role === 'manager' && u.status === 'APPROVED' && u.companyId === companyId)
          : allUsers.find(u => u.role === 'manager' && u.status === 'APPROVED');
        if (companyManager) {
          return { approverRole: 'manager', approverEmail: companyManager.email };
        }
        const companyAdmin = companyId
          ? allUsers.find(u => u.role === 'admin' && u.status === 'APPROVED' && u.companyId === companyId)
          : allUsers.find(u => u.role === 'admin' && u.status === 'APPROVED');
        if (companyAdmin) {
          return { approverRole: 'admin', approverEmail: companyAdmin.email };
        }
        return { approverRole: 'superadmin', approverEmail: HARDCODED_SUPER_ADMIN.email };
      }

      return { approverRole: 'superadmin', approverEmail: HARDCODED_SUPER_ADMIN.email };
    }

    /**
     * Auto-creates or activates the single Company owned by an Operations Admin
     * when Super Admin approves or provisions them.
     */
    syncAdminCompanyRecord(adminUser, makeActive = true) {
      if (!adminUser || adminUser.role !== 'admin') return null;
      let existing = (adminUser.companyId && window.LocalDB.getCompanyById(adminUser.companyId))
        || window.LocalDB.getCompanyByAdminUid(adminUser.uid);

      if (makeActive) {
        const nameConflict = window.LocalDB.getCompanyByName(adminUser.company);
        if (nameConflict && nameConflict.ownerAdminUid !== adminUser.uid && nameConflict.status === 'APPROVED') {
          throw new Error(`An approved company named "${adminUser.company}" already exists.`);
        }
        const comp = window.LocalDB.saveCompany({
          id: existing ? existing.id : ('cmp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4)),
          name: (adminUser.company || 'Enterprise Operations').trim(),
          ownerAdminUid: adminUser.uid,
          ownerAdminEmail: adminUser.email,
          status: 'APPROVED',
          approvedAt: (existing && existing.approvedAt) || new Date().toISOString()
        });
        window.LocalDB.updateUser(adminUser.uid, {
          companyId: comp.id,
          targetCompanyName: comp.name
        });
        if (typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('companies:updated', { detail: comp }));
        }
        return comp;
      } else if (existing) {
        const updatedComp = window.LocalDB.updateCompany(existing.id, { status: 'INACTIVE' });
        if (typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('companies:updated', { detail: updatedComp }));
        }
        return updatedComp;
      }
      return null;
    }

    /* =========================================================================
       3. APPROVAL & REJECTION ACTIONS (4-Tier Chain of Command + Company Isolation)
       ========================================================================= */

    approveAccount(targetUid, approverNotes = '') {
      if (!this.currentUser) throw new Error('Unauthorized');

      const target = window.LocalDB.getUserById(targetUid);
      if (!target) throw new Error('Target user not found');

      this.validateCanManageRecord(this.currentUser, target);

      // If Operations Admin is being approved, auto-create/activate their Company first
      let createdComp = null;
      if (target.role === 'admin') {
        createdComp = this.syncAdminCompanyRecord(target, true);
      }

      const updated = window.LocalDB.updateUser(targetUid, {
        status: 'APPROVED',
        companyId: createdComp ? createdComp.id : target.companyId,
        targetCompanyName: createdComp ? createdComp.name : target.targetCompanyName,
        approvedBy: this.currentUser.email,
        approvedAt: new Date().toISOString(),
        approverNotes: approverNotes
      });

      if (target.role === 'vendor') {
        const linkedVendorId = target.vendorId || (window.LocalDB.getVendorByUserId(targetUid) || {}).id;
        if (linkedVendorId) {
          window.LocalDB.updateVendor(linkedVendorId, {
            status: 'Pending Review',
            approvedBy: this.currentUser.email,
            approvalUnlockedAt: new Date().toISOString()
          });
        }
      }

      window.LocalDB.addAuditLog(
        this.currentUser.email,
        this.currentUser.role,
        createdComp
          ? `Approved ADMIN ${target.email} & Created Company "${createdComp.name}"`
          : `Approved ${target.role.toUpperCase()} account for ${target.email}`,
        targetUid,
        { companyId: updated.companyId || null }
      );

      if (this.currentUser.uid === targetUid) {
        this.currentUser = updated;
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(updated));
        this.notifyAuthListeners();
      }

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('auth:account-approved', { detail: { targetUid, target: updated, company: createdComp } }));
      }
      return updated;
    }

    rejectAccount(targetUid, reason) {
      if (!this.currentUser) throw new Error('Unauthorized');
      if (!reason || !reason.trim()) throw new Error('Mandatory rejection reason required.');

      const target = window.LocalDB.getUserById(targetUid);
      if (!target) throw new Error('Target user not found');

      this.validateCanManageRecord(this.currentUser, target);

      if (target.role === 'admin' && target.companyId) {
        this.syncAdminCompanyRecord(target, false);
      }

      const updated = window.LocalDB.updateUser(targetUid, {
        status: 'REJECTED',
        rejectionReason: reason,
        rejectedBy: this.currentUser.email,
        rejectedAt: new Date().toISOString()
      });

      if (target.role === 'vendor') {
        const linkedVendorId = target.vendorId || (window.LocalDB.getVendorByUserId(targetUid) || {}).id;
        if (linkedVendorId) {
          window.LocalDB.updateVendor(linkedVendorId, {
            status: 'Blocked',
            tier: 'Tier 1',
            rejectionReason: reason
          });
        }
      }

      window.LocalDB.addAuditLog(
        this.currentUser.email,
        this.currentUser.role,
        `Rejected ${target.role.toUpperCase()} account for ${target.email}: ${reason}`,
        targetUid,
        { reason, companyId: target.companyId || null }
      );

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('auth:account-rejected', { detail: { targetUid, reason } }));
      }
      return updated;
    }

    /**
     * Validates both hierarchical role authority AND strict per-company tenant boundary
     */
    validateCanManageRecord(actorUser, targetUser) {
      if (!actorUser) throw new Error('Unauthorized');
      this.validateCanApprove(actorUser.role, targetUser.role);
      if (actorUser.role !== 'superadmin') {
        if (!actorUser.companyId || targetUser.companyId !== actorUser.companyId) {
          throw new Error('Tenant Isolation Violation: You can only manage users belonging to your own Company.');
        }
      }
      return true;
    }

    /**
     * Validates if active role has authority to approve or manage target role
     */
    validateCanApprove(actorRole, targetRole) {
      const rank = { superadmin: 4, admin: 3, manager: 2, vendor: 1 };
      if (!actorRole || !rank[actorRole]) {
        throw new Error('Unauthorized: Invalid actor role.');
      }
      if (actorRole === 'superadmin' && targetRole !== 'superadmin') return true;
      if (rank[actorRole] > (rank[targetRole] || 0)) return true;
      throw new Error(`Unauthorized: ${actorRole} cannot manage ${targetRole} accounts.`);
    }

    /**
     * Returns junior roles strictly below actorRole in the 4-tier hierarchy
     * @param {string} actorRole
     * @returns {string[]}
     */
    getManagedJuniorRoles(actorRole) {
      if (actorRole === 'superadmin') return ['admin', 'manager', 'vendor'];
      if (actorRole === 'admin') return ['manager', 'vendor'];
      if (actorRole === 'manager') return ['vendor'];
      return [];
    }

    /**
     * Returns eligible supervisor accounts for reassigning a target role (scoped by companyId!)
     * @param {string} targetRole
     * @param {string|null} [companyId=null]
     * @returns {Array<object>}
     */
    getEligibleSupervisors(targetRole, companyId = null) {
      const rank = { superadmin: 4, admin: 3, manager: 2, vendor: 1 };
      const targetRank = rank[targetRole] || 1;
      const allUsers = window.LocalDB.getUsers();
      const eligible = allUsers.filter(u => {
        const isApproved = u.status === 'APPROVED' || u.role === 'superadmin';
        const higherRank = (rank[u.role] || 0) > targetRank;
        if (!isApproved || !higherRank) return false;
        if (u.role === 'superadmin') return true;
        if (companyId) return u.companyId === companyId;
        return true;
      });

      if (!eligible.some(u => u.role === 'superadmin')) {
        eligible.unshift({
          uid: 'usr_superadmin_01',
          name: 'Root Super Admin',
          email: HARDCODED_SUPER_ADMIN.email,
          role: 'superadmin'
        });
      }
      return eligible;
    }

    /**
     * Directly provisions a junior user account by an authorized higher authority
     */
    async createManagedUser({ email, password, name, role, company, targetCompanyId = '', category = 'Logistics / Freight', phone = '', status = 'APPROVED', assignedApproverEmail = '' }) {
      if (!this.currentUser) throw new Error('Unauthorized');
      this.validateCanApprove(this.currentUser.role, role);

      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPassword = (password || '').trim();
      const cleanBusinessName = (company || '').trim();
      if (!cleanEmail || !cleanPassword || cleanPassword.length < 6) {
        throw new Error('Valid email and password (min 6 characters) are required.');
      }
      if (window.LocalDB.getUserByEmail(cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }

      let resolvedCompanyId = null;
      let resolvedCompanyName = cleanBusinessName || 'Enterprise Partner';
      let targetCompanyName = null;

      if (role === 'admin') {
        if (!cleanBusinessName) throw new Error('Company Name is required for Operations Admin provisioning.');
        const conflict = window.LocalDB.getCompanyByName(cleanBusinessName);
        if (conflict && conflict.status === 'APPROVED') {
          throw new Error(`Company "${cleanBusinessName}" is already registered under another Operations Admin.`);
        }
        resolvedCompanyName = cleanBusinessName;
      } else {
        const chosenCompId = this.currentUser.role === 'superadmin' ? targetCompanyId : this.currentUser.companyId;
        const comp = window.LocalDB.getCompanyById(chosenCompId);
        if (!comp || comp.status !== 'APPROVED') {
          throw new Error('A valid Approved Company must be selected.');
        }
        resolvedCompanyId = comp.id;
        targetCompanyName = comp.name;
        resolvedCompanyName = role === 'manager' ? comp.name : (cleanBusinessName || 'Vendor Business');
      }

      const defaultRouting = this.resolveApprovalRouting(role, resolvedCompanyId);
      const supervisorEmail = assignedApproverEmail || defaultRouting.approverEmail;
      const supervisorUser = window.LocalDB.getUserByEmail(supervisorEmail);
      const supervisorRole = supervisorUser ? supervisorUser.role : defaultRouting.approverRole;

      const newUid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
      const hashedPassword = await this.hashPassword(cleanPassword);

      const newUser = {
        uid: newUid,
        email: cleanEmail,
        password: hashedPassword,
        name: (name || '').trim() || cleanEmail.split('@')[0],
        role: role,
        status: status || 'APPROVED',
        company: resolvedCompanyName,
        companyId: resolvedCompanyId,
        targetCompanyName: targetCompanyName,
        category: category,
        phone: (phone || '').trim(),
        assignedApproverRole: supervisorRole,
        assignedApproverEmail: supervisorEmail,
        assignedApprover: supervisorEmail,
        createdBy: this.currentUser.email,
        createdAt: new Date().toISOString()
      };

      // If SuperAdmin directly provisions an APPROVED Operations Admin, auto-create their Company
      if (role === 'admin' && newUser.status === 'APPROVED') {
        const createdComp = this.syncAdminCompanyRecord(newUser, true);
        if (createdComp) {
          newUser.companyId = createdComp.id;
          newUser.targetCompanyName = createdComp.name;
        }
      }

      if (role === 'vendor') {
        const newVendorId = `VEN-${Math.floor(1000 + Math.random() * 9000)}`;
        newUser.vendorId = newVendorId;
        window.LocalDB.saveVendor({
          id: newVendorId,
          userId: newUid,
          companyId: resolvedCompanyId,
          targetCompanyName: targetCompanyName,
          name: newUser.company || newUser.name,
          dba: newUser.company,
          category: category,
          ein: '',
          email: cleanEmail,
          phone: newUser.phone,
          address: '',
          status: status === 'APPROVED' ? 'Pending Review' : (status === 'SUSPENDED' || status === 'REJECTED' ? 'Blocked' : 'Pending Review'),
          tier: 'Tier 2',
          assignedManager: supervisorEmail,
          submissionDate: new Date().toISOString(),
          progressPercent: 0,
          docs: []
        });
      }

      window.LocalDB.saveUser(newUser);
      window.LocalDB.addAuditLog(
        this.currentUser.email,
        this.currentUser.role,
        `Provisioned ${role.toUpperCase()} account for ${cleanEmail} (Supervisor: ${supervisorEmail})`,
        newUid,
        { status: newUser.status, supervisor: supervisorEmail, companyId: newUser.companyId }
      );
      return newUser;
    }

    /**
     * Edits and/or reassigns a junior user account within authority hierarchy & company isolation
     */
    updateManagedUser(targetUid, updates) {
      if (!this.currentUser) throw new Error('Unauthorized');
      const target = window.LocalDB.getUserById(targetUid);
      if (!target) throw new Error('Target user not found.');
      if (target.role === 'superadmin') throw new Error('Root Super Admin cannot be modified.');

      this.validateCanManageRecord(this.currentUser, target);

      const newRole = updates.role || target.role;
      this.validateCanApprove(this.currentUser.role, newRole);

      let nextCompanyId = target.companyId;
      let nextTargetCompanyName = target.targetCompanyName;
      let nextCompanyName = updates.company !== undefined ? updates.company.trim() : target.company;

      // Allow SuperAdmin to reassign company for managers/vendors
      if (this.currentUser.role === 'superadmin' && newRole !== 'admin' && updates.targetCompanyId) {
        const chosenComp = window.LocalDB.getCompanyById(updates.targetCompanyId);
        if (chosenComp && chosenComp.status === 'APPROVED') {
          nextCompanyId = chosenComp.id;
          nextTargetCompanyName = chosenComp.name;
          if (newRole === 'manager') nextCompanyName = chosenComp.name;
        }
      }

      const supervisorEmail = updates.assignedApproverEmail !== undefined
        ? updates.assignedApproverEmail
        : (target.assignedApproverEmail || target.assignedApprover || '');
      const supervisorUser = supervisorEmail ? window.LocalDB.getUserByEmail(supervisorEmail) : null;
      const supervisorRole = supervisorUser ? supervisorUser.role : (target.assignedApproverRole || 'superadmin');

      const sanitizedUpdates = {
        name: updates.name !== undefined ? updates.name.trim() : target.name,
        company: nextCompanyName,
        companyId: nextCompanyId,
        targetCompanyName: nextTargetCompanyName,
        category: updates.category !== undefined ? updates.category : target.category,
        phone: updates.phone !== undefined ? updates.phone.trim() : target.phone,
        role: newRole,
        status: updates.status !== undefined ? updates.status : target.status,
        assignedApproverEmail: supervisorEmail,
        assignedApprover: supervisorEmail,
        assignedApproverRole: supervisorRole,
        modifiedBy: this.currentUser.email
      };

      const updated = window.LocalDB.updateUser(targetUid, sanitizedUpdates);

      // Sync Admin's auto-created Company if Admin status or company name changed
      if (updated.role === 'admin') {
        const isActive = updated.status === 'APPROVED';
        const comp = this.syncAdminCompanyRecord(updated, isActive);
        if (comp) {
          // Propagate renamed company name to its scoped Managers, Vendors & Dossiers
          window.LocalDB.getUsers().forEach(u => {
            if (u.companyId === comp.id) {
              const patch = { targetCompanyName: comp.name };
              if (u.role === 'manager' || u.role === 'admin') patch.company = comp.name;
              window.LocalDB.updateUser(u.uid, patch);
            }
          });
          window.LocalDB.getVendorsForCompany(comp.id).forEach(v => {
            window.LocalDB.updateVendor(v.id, { targetCompanyName: comp.name });
          });
        }
      }

      // Sync linked vendor dossier if target is or became a vendor
      if (updated.role === 'vendor') {
        const linkedVendor = (updated.vendorId && window.LocalDB.getVendorById(updated.vendorId))
          || window.LocalDB.getVendorByUserId(targetUid);
        if (linkedVendor) {
          const dossierUpdates = {
            name: updated.company || updated.name,
            companyId: updated.companyId,
            targetCompanyName: updated.targetCompanyName,
            category: updated.category || linkedVendor.category,
            phone: updated.phone || linkedVendor.phone,
            assignedManager: supervisorEmail || linkedVendor.assignedManager
          };
          if (updated.status === 'REJECTED' || updated.status === 'SUSPENDED') {
            dossierUpdates.status = 'Blocked';
          } else if (updated.status === 'APPROVED' && linkedVendor.status === 'Blocked' && !linkedVendor.rejectionReason) {
            dossierUpdates.status = 'Pending Review';
          }
          window.LocalDB.updateVendor(linkedVendor.id, dossierUpdates);
        } else {
          const newVendorId = `VEN-${Math.floor(1000 + Math.random() * 9000)}`;
          window.LocalDB.updateUser(targetUid, { vendorId: newVendorId });
          window.LocalDB.saveVendor({
            id: newVendorId,
            userId: targetUid,
            companyId: updated.companyId,
            targetCompanyName: updated.targetCompanyName,
            name: updated.company || updated.name,
            dba: updated.company,
            category: updated.category || 'Logistics / Freight',
            ein: '',
            email: updated.email,
            phone: updated.phone || '',
            address: '',
            status: 'Pending Review',
            tier: 'Tier 2',
            assignedManager: supervisorEmail,
            submissionDate: new Date().toISOString(),
            progressPercent: 0,
            docs: []
          });
        }
      }

      window.LocalDB.addAuditLog(
        this.currentUser.email,
        this.currentUser.role,
        `Updated/Reassigned ${updated.role.toUpperCase()} account (${updated.email})`,
        targetUid,
        { ...sanitizedUpdates, companyId: updated.companyId }
      );

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('localdb:state-imported'));
      }
      return updated;
    }

    /**
     * Permanently removes a junior user account and cleans up linked dossier / admin company
     */
    deleteManagedUser(targetUid) {
      if (!this.currentUser) throw new Error('Unauthorized');
      if (this.currentUser.uid === targetUid) throw new Error('Cannot remove your currently signed-in account.');

      const target = window.LocalDB.getUserById(targetUid);
      if (!target) throw new Error('Target user not found.');
      if (target.role === 'superadmin') throw new Error('Root Super Admin cannot be removed.');

      this.validateCanManageRecord(this.currentUser, target);

      if (target.role === 'admin' && target.companyId) {
        this.syncAdminCompanyRecord(target, false);
      }

      if (target.role === 'vendor') {
        const linkedVendor = (target.vendorId && window.LocalDB.getVendorById(target.vendorId))
          || window.LocalDB.getVendorByUserId(targetUid);
        if (linkedVendor) {
          window.LocalDB.deleteVendor(linkedVendor.id);
        }
      }

      window.LocalDB.deleteUser(targetUid);
      window.LocalDB.addAuditLog(
        this.currentUser.email,
        this.currentUser.role,
        `Removed ${target.role.toUpperCase()} user account: ${target.email}`,
        targetUid,
        { removedCompany: target.company, companyId: target.companyId }
      );

      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('localdb:state-imported'));
      }
      return true;
    }

    /* =========================================================================
       4. SIGNOUT & RBAC SESSION GUARDS
       ========================================================================= */

    /**
     * Signs out active user and clears session storage
     */
    signOut() {
      if (this.currentUser) {
        window.LocalDB.addAuditLog(this.currentUser.email, this.currentUser.role, 'User Signed Out', this.currentUser.uid);
      }
      this.currentUser = null;
      sessionStorage.removeItem(SESSION_USER_KEY);
      sessionStorage.removeItem('portal_user_role');
      this.notifyAuthListeners();
      console.log('🔒 User signed out. Session cleared.');
    }

    /**
     * RBAC Session Guard: Verifies user has permission to access a target view/action
     * @param {string|string[]} allowedRoles 
     * @returns {boolean}
     */
    checkRBAC(allowedRoles) {
      if (!this.currentUser) return false;
      if (this.currentUser.status !== 'APPROVED') return false;

      const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
      return roles.includes(this.currentUser.role);
    }
  }

  // Export singleton globally
  window.PortalAuth = new HybridAuthController();

})(window);
