/**
 * Master Application Controller & SPA View Switcher
 * Author: Abhinaba Das (Backend Logic, State & Firebase Lead)
 * Project: B2B Vendor Onboarding & Compliance Portal (PST_PD_116)
 * 
 * Milestones Implemented:
 * - Week 1: Partitioned LocalDB Engine integration, JSON State Import/Export, Repository setup
 * - Week 2: Hybrid Auth Controller, 4-Tier Enterprise Chain of Command, Modular SPA View Switcher,
 *           RBAC Session Guards, Manager Requirement Builder persistence, Dynamic Vendor DOM generator,
 *           Quota-Safe PDF metadata extraction, Strict Vendor UID data isolation, Deterministic 0-100% progress math
 */

(function (window, document) {
  'use strict';

  // Master App Controller
  const App = {
    activeCountdownInterval: null,

    init() {
      console.log('🚀 Initializing TrustVendor Master Application Controller...');

      // 1. Initialize LocalDB & Auth
      window.LocalDB.init();

      // 2. Bind Environment Mode Switcher (Production vs Demo/Sandbox)
      this.bindDemoModeToggle();

      // 3. Bind Auth UI (Sign In, Sign Up, Quick Logins)
      this.bindAuthCardUI();

      // 4. Bind Super Admin, Admin & Manager approval queues via event delegation
      this.bindApprovalQueueActions();

      // 5. Bind Manager Requirement Builder
      this.bindManagerRequirementBuilder();

      // 6. Bind Quota-Safe PDF metadata extraction & Progress calculation
      this.bindQuotaSafeUploadsAndProgress();

      // 7. Bind LocalDB JSON State Import & Export
      this.bindLocalDBStateExportImport();

      // 8. Bind Junior User Management, Audit Logs & Editable System Settings
      this.bindJuniorUserManagement();
      this.bindAuditLogControls();
      this.bindSystemSettingsModal();

      // 9. Subscribe to Auth changes and route view
      window.PortalAuth.onAuthStateChanged(user => {
        this.routeBasedOnAuth(user);
      });

      // 10. Bind global teammate custom events
      this.bindTeammateEventBridge();

      // 11. Bind logout buttons via event delegation (handles dynamically rendered buttons)
      document.addEventListener('click', (e) => {
        const logoutBtn = e.target.closest('[data-action-logout]');
        if (!logoutBtn) return;
        e.preventDefault();
        this.handleSignOut();
      });
    },

    /* =========================================================================
       1. MODULAR SPA VIEW SWITCHER & 4-TIER RBAC ROUTER
       ========================================================================= */

    /**
     * Routes SPA view according to active authenticated user role & approval status
     * @param {object|null} user 
     */
    routeBasedOnAuth(user) {
      if (window.PortalUI && typeof window.PortalUI.clearPendingToasts === 'function') {
        window.PortalUI.clearPendingToasts();
      }
      const viewAuth = document.getElementById('view-auth');
      const viewPending = document.getElementById('view-pending');
      const viewSuperAdmin = document.getElementById('view-superadmin');
      const viewAdmin = document.getElementById('view-admin');
      const viewManager = document.getElementById('view-manager');
      const viewVendor = document.getElementById('view-vendor');
      const appShell = document.getElementById('portalAppShell');

      // Hide all main containers first
      if (viewAuth) viewAuth.classList.add('d-none');
      if (viewPending) viewPending.classList.add('d-none');
      if (viewSuperAdmin) viewSuperAdmin.classList.add('d-none');
      if (viewAdmin) viewAdmin.classList.add('d-none');
      if (viewManager) viewManager.classList.add('d-none');
      if (viewVendor) viewVendor.classList.add('d-none');
      if (appShell) appShell.classList.add('d-none');

      // Case 1: Unauthenticated -> Show Auth View (Sign In / Sign Up)
      if (!user) {
        if (viewAuth) viewAuth.classList.remove('d-none');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // Case 2: Authenticated but Account PENDING_APPROVAL -> Show Holding Screen (no dashboard/settings nav)
      if (user.status === 'PENDING_APPROVAL') {
        if (appShell) appShell.classList.remove('d-none');
        this.updateSidebarAndTopbarForUser(user, true);
        if (viewPending) {
          viewPending.classList.remove('d-none');
          this.renderPendingHoldingScreen(user);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // Case 3: Account REJECTED or SUSPENDED -> Show Holding Screen (no dashboard/settings nav)
      if (user.status === 'REJECTED' || user.status === 'SUSPENDED') {
        if (appShell) appShell.classList.remove('d-none');
        this.updateSidebarAndTopbarForUser(user, true);
        if (viewPending) {
          viewPending.classList.remove('d-none');
          if (user.status === 'SUSPENDED') {
            this.renderSuspendedHoldingScreen(user);
          } else {
            this.renderRejectedHoldingScreen(user);
          }
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // Case 4: Approved User -> Show Authenticated App Shell and Role Dashboard
      if (appShell) appShell.classList.remove('d-none');
      this.updateSidebarAndTopbarForUser(user, false);

      if (user.role === 'superadmin') {
        if (viewSuperAdmin) viewSuperAdmin.classList.remove('d-none');
        this.renderSuperAdminDashboard();
      } else if (user.role === 'admin') {
        if (viewAdmin) viewAdmin.classList.remove('d-none');
        this.renderAdminDashboard();
      } else if (user.role === 'manager') {
        if (viewManager) viewManager.classList.remove('d-none');
        this.renderManagerWorkspace();
      } else if (user.role === 'vendor') {
        if (viewVendor) viewVendor.classList.remove('d-none');
        this.renderVendorWorkspace(user);
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    /**
     * Updates Desktop Sidebar and Topbar profile information
     * @param {object} user 
     */
    updateSidebarAndTopbarForUser(user, isHoldingState = false) {
      const avatarEl = document.getElementById('sidebarUserAvatar');
      const nameEl = document.getElementById('sidebarUserName');
      const roleTextEl = document.getElementById('sidebarUserRole');
      const roleBadge = document.getElementById('sidebarRoleBadge');
      const topbarRoleBadge = document.getElementById('topbarRoleBadge');
      const topbarTitle = document.getElementById('topbarTitle');

      const initials = (user.name || user.email || 'US')
        .split(' ')
        .map(n => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

      if (avatarEl) avatarEl.textContent = initials;
      if (nameEl) nameEl.textContent = user.name || user.email;

      let roleLabel = 'User';
      let pillClass = 'role-pill-vendor';
      let icon = 'bi-person';

      if (isHoldingState) {
        roleLabel = user.status === 'REJECTED' ? 'Rejected Account' : (user.status === 'SUSPENDED' ? 'Suspended' : 'Pending Review');
        pillClass = 'role-pill-pending';
        icon = 'bi-hourglass-split';
        if (roleTextEl) roleTextEl.textContent = user.company || 'Awaiting Authorization';
        if (topbarTitle) topbarTitle.textContent = 'Account Authorization Status';
      } else if (user.role === 'superadmin') {
        roleLabel = 'Super Admin';
        pillClass = 'role-pill-superadmin';
        icon = 'bi-shield-shaded';
        if (roleTextEl) roleTextEl.textContent = 'Root Authority / Governance';
        if (topbarTitle) topbarTitle.textContent = 'Super Admin Governance Portal';
      } else if (user.role === 'admin') {
        roleLabel = 'Operations Admin';
        pillClass = 'role-pill-admin';
        icon = 'bi-shield-lock';
        if (roleTextEl) roleTextEl.textContent = 'Enterprise Operations Lead';
        if (topbarTitle) topbarTitle.textContent = 'Enterprise Operations Admin Portal';
      } else if (user.role === 'manager') {
        roleLabel = 'Procurement Manager';
        pillClass = 'role-pill-manager';
        icon = 'bi-shield-check';
        if (roleTextEl) roleTextEl.textContent = 'Sr. Procurement Lead';
        if (topbarTitle) topbarTitle.textContent = 'Procurement Compliance Dashboard';
      } else if (user.role === 'vendor') {
        roleLabel = 'External Vendor POC';
        pillClass = 'role-pill-vendor';
        icon = 'bi-building-check';
        if (roleTextEl) roleTextEl.textContent = user.company || 'External Supplier';
        if (topbarTitle) topbarTitle.textContent = 'Vendor Onboarding & Compliance Workspace';
      }

      const badgeHtml = `<i class="bi ${icon}"></i> <span>${roleLabel}</span>`;
      if (roleBadge) {
        roleBadge.className = `role-pill ${pillClass} w-100 text-center justify-content-center`;
        roleBadge.innerHTML = badgeHtml;
      }
      if (topbarRoleBadge) {
        topbarRoleBadge.className = `role-pill ${pillClass} d-none d-sm-inline-flex`;
        topbarRoleBadge.innerHTML = badgeHtml;
      }

      this.renderRoleNavigation(isHoldingState ? null : user.role);
    },

    /**
     * Dynamically renders strictly usable navigation items per role (zero dead placeholders)
     * @param {string|null} role
     */
    renderRoleNavigation(role) {
      const desktopNav = document.getElementById('sidebarNavList');
      const mobileNav = document.getElementById('mobileNavList');

      const navMap = {
        superadmin: [
          { key: 'sa-overview', icon: 'bi-speedometer2', label: 'Overview & Queues', tabTarget: '#saTabOverviewBtn', active: true },
          { key: 'sa-users', icon: 'bi-people-fill', label: 'Manage Junior Users', tabTarget: '#saTabUsersBtn' },
          { key: 'sa-audit', icon: 'bi-journal-text', label: 'Audit Logs', tabTarget: '#saTabAuditBtn' },
          { key: 'settings', icon: 'bi-gear-wide-connected', label: 'System Settings', modalTarget: '#systemSettingsModal' }
        ],
        admin: [
          { key: 'adm-overview', icon: 'bi-clipboard-check', label: 'Approval Queues', tabTarget: '#admTabOverviewBtn', active: true },
          { key: 'adm-users', icon: 'bi-people-fill', label: 'Manage Staff & Vendors', tabTarget: '#admTabUsersBtn' },
          { key: 'adm-audit', icon: 'bi-journal-text', label: 'Audit Activity', tabTarget: '#admTabAuditBtn' },
          { key: 'settings', icon: 'bi-gear-wide-connected', label: 'System Settings', modalTarget: '#systemSettingsModal' }
        ],
        manager: [
          { key: 'mgr-register', icon: 'bi-table', label: 'Compliance Register', tabTarget: '#mgrTabRegisterBtn', active: true },
          { key: 'mgr-approvals', icon: 'bi-people', label: 'Vendor Management', tabTarget: '#mgrTabApprovalsBtn' },
          { key: 'mgr-requirements', icon: 'bi-sliders', label: 'Requirement Builder', tabTarget: '#mgrTabRequirementsBtn' }
        ],
        vendor: [
          { key: 'ven-wizard', icon: 'bi-ui-checks-grid', label: 'Onboarding Wizard', tabTarget: '#tabVendorWizardBtn', active: true },
          { key: 'ven-status', icon: 'bi-shield-check', label: 'Compliance Status', tabTarget: '#tabVendorStatusBtn' }
        ]
      };

      const items = role ? (navMap[role] || []) : [];

      const buildHtml = (headerText) => {
        if (!items.length) {
          return `
            <div class="text-uppercase text-muted fw-semibold px-3 mb-2" style="font-size:0.68rem; letter-spacing:0.06em;">${headerText}</div>
            <div class="px-3 py-2 text-muted small">Restricted until account approval.</div>
          `;
        }
        return `
          <div class="text-uppercase text-muted fw-semibold px-3 mb-2" style="font-size:0.68rem; letter-spacing:0.06em;">${headerText}</div>
          ${items.map(item => `
            <a href="#" class="nav-link ${item.active ? 'active' : ''}" data-portal-nav="${item.key}" ${item.tabTarget ? `data-tab-target="${item.tabTarget}"` : ''} ${item.modalTarget ? `data-modal-target="${item.modalTarget}"` : ''}>
              <i class="bi ${item.icon}" aria-hidden="true"></i>
              <span>${item.label}</span>
            </a>
          `).join('')}
        `;
      };

      if (desktopNav) desktopNav.innerHTML = buildHtml('Workspace Navigation');
      if (mobileNav) mobileNav.innerHTML = buildHtml('Navigation Menu');
    },

    /* =========================================================================
       2. AUTHENTICATION & LOGIN/SIGNUP UI BINDINGS
       ========================================================================= */

    bindDemoModeToggle() {
      const toggle = document.getElementById('toggleDemoMode');
      const settingsToggle = document.getElementById('settingsEnvModeSwitch');
      const modeBadge = document.getElementById('modeIndicatorBadge');
      const demoSection = document.getElementById('demoPersonaSection');
      const superAdminHint = document.getElementById('superAdminHint');
      const settingsBadge = document.getElementById('settingsModalModeBadge');

      const updateUIForMode = (isDemo) => {
        if (toggle) toggle.checked = isDemo;
        if (settingsToggle) settingsToggle.checked = isDemo;
        if (modeBadge) {
          if (isDemo) {
            modeBadge.className = 'tv-stage-badge is-demo';
            modeBadge.innerHTML = '<span class="tv-stage-dot" aria-hidden="true"></span> Demo / Sandbox';
          } else {
            modeBadge.className = 'tv-stage-badge';
            modeBadge.innerHTML = '<span class="tv-stage-dot" aria-hidden="true"></span> Production Mode';
          }
        }
        if (settingsBadge) {
          if (isDemo) {
            settingsBadge.className = 'tv-stage-badge is-demo';
            settingsBadge.innerHTML = '<span class="tv-stage-dot" aria-hidden="true"></span> Sandbox / Demo Stage';
          } else {
            settingsBadge.className = 'tv-stage-badge';
            settingsBadge.innerHTML = '<span class="tv-stage-dot" aria-hidden="true"></span> Live Production Mode';
          }
        }
        if (demoSection) {
          demoSection.classList.toggle('d-none', !isDemo);
        }
        if (superAdminHint) {
          superAdminHint.classList.toggle('d-none', !isDemo);
        }
      };

      const isDemo = window.LocalDB.isDemoMode();
      updateUIForMode(isDemo);

      let pendingModeChange = null;
      const confirmModalEl = document.getElementById('modeSwitchConfirmModal');
      const confirmMsgEl = document.getElementById('modeSwitchConfirmMessage');
      const btnConfirmSwitch = document.getElementById('btnConfirmModeSwitch');
      const btnExportFirst = document.getElementById('btnModeSwitchExportFirst');

      const applyModeSwitch = (isChecked) => {
        const newMode = isChecked ? 'demo' : 'production';
        window.LocalDB.setEnvironmentMode(newMode);
        updateUIForMode(isChecked);

        const hasActiveUser = window.PortalAuth && window.PortalAuth.isAuthenticated();
        const keptSession = hasActiveUser && window.PortalAuth && typeof window.PortalAuth.syncSessionWithDatabase === 'function'
          ? window.PortalAuth.syncSessionWithDatabase()
          : true;

        if (isChecked) {
          window.PortalUI.showToast(
            keptSession
              ? 'Switched to Sandbox / Demo Stage with sample vendor profiles and quick test logins.'
              : 'Switched to Sandbox / Demo Stage. Sign in with any demo persona to explore sample data.',
            'warning',
            'Demo Stage Activated'
          );
        } else {
          window.PortalUI.showSuccessToast(
            keptSession
              ? 'Switched to Live Production Mode. Clean database state initialized with zero sample vendors.'
              : 'Switched to Live Production Mode. Demo session cleared cleanly.',
            'Production Mode Active'
          );
        }
      };

      const promptModeSwitch = (sourceSwitchEl, isChecked) => {
        if (!confirmModalEl || typeof bootstrap === 'undefined') {
          applyModeSwitch(isChecked);
          return;
        }
        sourceSwitchEl.checked = !isChecked;
        pendingModeChange = isChecked;
        if (confirmMsgEl) {
          confirmMsgEl.textContent = isChecked
            ? 'Switching to Sandbox / Demo mode will replace all current localStorage data with sample demo accounts and vendors.'
            : 'Switching to Live Production mode will clear all demo data and initialize a clean database state.';
        }
        bootstrap.Modal.getOrCreateInstance(confirmModalEl).show();
      };

      if (toggle) {
        toggle.addEventListener('change', (e) => promptModeSwitch(toggle, e.target.checked));
      }
      if (settingsToggle) {
        settingsToggle.addEventListener('change', (e) => promptModeSwitch(settingsToggle, e.target.checked));
      }

      if (btnExportFirst) {
        btnExportFirst.addEventListener('click', () => {
          const btnExportJSON = document.getElementById('btnExportLocalDBJSON');
          if (btnExportJSON) btnExportJSON.click();
        });
      }

      if (btnConfirmSwitch) {
        btnConfirmSwitch.addEventListener('click', () => {
          if (pendingModeChange === null) return;
          const targetChecked = pendingModeChange;
          pendingModeChange = null;
          if (confirmModalEl && typeof bootstrap !== 'undefined') {
            bootstrap.Modal.getOrCreateInstance(confirmModalEl).hide();
          }
          applyModeSwitch(targetChecked);
        });
      }

      const settingsModal = document.getElementById('systemSettingsModal');
      if (settingsModal) {
        settingsModal.addEventListener('show.bs.modal', () => {
          updateUIForMode(window.LocalDB.isDemoMode());
        });
      }
    },

    bindAuthCardUI() {
      // 1. Sign In Form
      const signInForm = document.getElementById('authSignInForm');
      if (signInForm) {
        signInForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const emailInput = document.getElementById('signInEmail');
          const passwordInput = document.getElementById('signInPassword');
          const submitBtn = document.getElementById('btnSignInSubmit');
          const spinner = document.getElementById('signInSpinner');

          if (!signInForm.checkValidity()) {
            signInForm.classList.add('was-validated');
            return;
          }

          if (submitBtn) submitBtn.disabled = true;
          if (spinner) spinner.classList.remove('d-none');

          try {
            const { user, requiresApproval } = await window.PortalAuth.signInWithEmailAndPassword(
              emailInput.value,
              passwordInput.value
            );

            if (requiresApproval) {
              window.PortalUI.showToast('Account is awaiting administrative review.', 'warning', 'Pending Approval');
            } else {
              window.PortalUI.showSuccessToast(`Welcome back, ${user.name || user.email}!`, 'Signed In Successfully');
            }
          } catch (err) {
            window.PortalUI.showErrorToast(err.message, 'Authentication Error');
          } finally {
            if (submitBtn) submitBtn.disabled = false;
            if (spinner) spinner.classList.add('d-none');
          }
        });
      }

      // 2. Sign Up Form (Dynamic per Role: Ops Admin vs Manager vs Vendor + Approved Companies Dropdown)
      const signUpForm = document.getElementById('authSignUpForm');
      const roleSelectEl = document.getElementById('signUpRole');
      const adminCompanyGroup = document.getElementById('signUpAdminCompanyGroup');
      const adminCompanyInput = document.getElementById('signUpCompany');
      const vendorCompanyGroup = document.getElementById('signUpVendorCompanyGroup');
      const vendorBusinessInput = document.getElementById('signUpVendorBusinessName');
      const targetCompanyGroup = document.getElementById('signUpTargetCompanyGroup');
      const targetCompanySelect = document.getElementById('signUpTargetCompany');
      const targetCompanyHelp = document.getElementById('signUpTargetCompanyHelp');
      const noCompanyAlert = document.getElementById('signUpNoCompanyAlert');
      const signUpSubmitBtn = document.getElementById('btnSignUpSubmit');

      const updateSignUpRoleUI = () => {
        if (!roleSelectEl) return;
        const selectedRole = roleSelectEl.value;
        const approvedCompanies = (window.LocalDB && typeof window.LocalDB.getApprovedCompanies === 'function')
          ? window.LocalDB.getApprovedCompanies()
          : [];

        if (targetCompanySelect) {
          const prevVal = targetCompanySelect.value;
          if (approvedCompanies.length > 0) {
            targetCompanySelect.innerHTML = `<option value="">-- Select Approved Company --</option>` +
              approvedCompanies.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
            if (prevVal && approvedCompanies.some(c => c.id === prevVal)) {
              targetCompanySelect.value = prevVal;
            } else if (approvedCompanies.length === 1) {
              targetCompanySelect.value = approvedCompanies[0].id;
            }
            targetCompanySelect.disabled = false;
          } else {
            targetCompanySelect.innerHTML = `<option value="">No approved companies registered yet</option>`;
            targetCompanySelect.disabled = true;
          }
        }

        if (selectedRole === 'admin') {
          if (adminCompanyGroup) adminCompanyGroup.classList.remove('d-none');
          if (adminCompanyInput) adminCompanyInput.required = true;
          if (vendorCompanyGroup) vendorCompanyGroup.classList.add('d-none');
          if (vendorBusinessInput) vendorBusinessInput.required = false;
          if (targetCompanyGroup) targetCompanyGroup.classList.add('d-none');
          if (targetCompanySelect) targetCompanySelect.required = false;
          if (noCompanyAlert) noCompanyAlert.classList.add('d-none');
          if (signUpSubmitBtn) signUpSubmitBtn.disabled = false;
        } else {
          if (adminCompanyGroup) adminCompanyGroup.classList.add('d-none');
          if (adminCompanyInput) adminCompanyInput.required = false;
          if (targetCompanyGroup) targetCompanyGroup.classList.remove('d-none');
          if (targetCompanySelect) targetCompanySelect.required = true;

          if (selectedRole === 'vendor') {
            if (vendorCompanyGroup) vendorCompanyGroup.classList.remove('d-none');
            if (vendorBusinessInput) vendorBusinessInput.required = true;
            if (targetCompanyHelp) targetCompanyHelp.textContent = 'Select the approved Operations Admin company you want to sign up under.';
          } else {
            if (vendorCompanyGroup) vendorCompanyGroup.classList.add('d-none');
            if (vendorBusinessInput) vendorBusinessInput.required = false;
            if (targetCompanyHelp) targetCompanyHelp.textContent = 'Select the approved Operations Admin company you will manage.';
          }

          const hasCompanies = approvedCompanies.length > 0;
          if (noCompanyAlert) noCompanyAlert.classList.toggle('d-none', hasCompanies);
          if (signUpSubmitBtn) signUpSubmitBtn.disabled = !hasCompanies;
        }
      };

      if (roleSelectEl) {
        roleSelectEl.addEventListener('change', updateSignUpRoleUI);
      }
      const signUpTabBtn = document.getElementById('authTabSignUpBtn');
      if (signUpTabBtn) {
        signUpTabBtn.addEventListener('shown.bs.tab', updateSignUpRoleUI);
      }
      ['companies:updated', 'localdb:mode-changed', 'localdb:state-imported'].forEach(evtName => {
        window.addEventListener(evtName, updateSignUpRoleUI);
      });
      updateSignUpRoleUI();

      if (signUpForm) {
        signUpForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const nameInput = document.getElementById('signUpName');
          const emailInput = document.getElementById('signUpEmail');
          const passwordInput = document.getElementById('signUpPassword');
          const roleSelect = document.getElementById('signUpRole');
          const categorySelect = document.getElementById('signUpCategory');
          const submitBtn = document.getElementById('btnSignUpSubmit');
          const spinner = document.getElementById('signUpSpinner');

          if (!signUpForm.checkValidity()) {
            signUpForm.classList.add('was-validated');
            return;
          }

          if (submitBtn) submitBtn.disabled = true;
          if (spinner) spinner.classList.remove('d-none');

          try {
            const roleVal = roleSelect.value;
            const companyText = roleVal === 'admin'
              ? (adminCompanyInput ? adminCompanyInput.value : '')
              : (roleVal === 'vendor' && vendorBusinessInput ? vendorBusinessInput.value : '');
            const targetCompanyId = targetCompanySelect ? targetCompanySelect.value : '';

            const newUser = await window.PortalAuth.createUserWithEmailAndPassword({
              email: emailInput.value,
              password: passwordInput.value,
              name: nameInput.value,
              role: roleVal,
              company: companyText,
              targetCompanyId: targetCompanyId,
              category: categorySelect ? categorySelect.value : 'Logistics / Freight'
            });

            signUpForm.reset();
            signUpForm.classList.remove('was-validated');
            updateSignUpRoleUI();

            window.PortalUI.showToast(
              `Registration submitted! Your account is routed to ${newUser.assignedApproverRole.toUpperCase()} for approval.`,
              'info',
              'Approval Request Dispatched'
            );
          } catch (err) {
            window.PortalUI.showErrorToast(err.message, 'Sign Up Failed');
          } finally {
            updateSignUpRoleUI();
            if (spinner) spinner.classList.add('d-none');
          }
        });
      }

      // 2b. Password Visibility Toggles (Sign In & Sign Up)
      document.querySelectorAll('.btn-toggle-password').forEach(toggleBtn => {
        toggleBtn.addEventListener('click', () => {
          const targetSelector = toggleBtn.getAttribute('data-target');
          const input = targetSelector ? document.querySelector(targetSelector) : null;
          if (!input) return;
          const isPassword = input.type === 'password';
          input.type = isPassword ? 'text' : 'password';
          const icon = toggleBtn.querySelector('i');
          if (icon) {
            icon.className = isPassword ? 'bi bi-eye-slash' : 'bi bi-eye';
          }
          toggleBtn.setAttribute('aria-pressed', isPassword ? 'true' : 'false');
          toggleBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
        });
      });

      // 2c. Interactive Role Selector Tiles & Password Strength Meter (Sign Up)
      const roleTiles = document.querySelectorAll('#signUpRoleCards .auth-role-tile');
      const flowApprovalStep = document.getElementById('authFlowApprovalStep');
      const syncRoleTiles = (val) => {
        roleTiles.forEach(tile => {
          const isActive = tile.getAttribute('data-role-value') === val;
          tile.classList.toggle('active', isActive);
          tile.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        if (flowApprovalStep) {
          flowApprovalStep.innerHTML = val === 'admin'
            ? '<span class="auth-flow-num">3</span> Super Admin Approval'
            : '<span class="auth-flow-num">3</span> Company Approval';
        }
      };
      roleTiles.forEach(tile => {
        tile.addEventListener('click', () => {
          const val = tile.getAttribute('data-role-value');
          if (roleSelectEl && val) {
            roleSelectEl.value = val;
            roleSelectEl.dispatchEvent(new Event('change'));
            syncRoleTiles(val);
          }
        });
      });
      if (roleSelectEl) {
        roleSelectEl.addEventListener('change', () => syncRoleTiles(roleSelectEl.value));
        syncRoleTiles(roleSelectEl.value);
      }

      const signUpPwInput = document.getElementById('signUpPassword');
      const signUpPwLabel = document.getElementById('signUpPasswordStrengthLabel');
      const pwSegs = [
        document.getElementById('pwSeg1'),
        document.getElementById('pwSeg2'),
        document.getElementById('pwSeg3')
      ];
      if (signUpPwInput && signUpPwLabel) {
        signUpPwInput.addEventListener('input', () => {
          const val = signUpPwInput.value || '';
          pwSegs.forEach(s => { if (s) s.className = 'auth-strength-seg'; });
          if (!val) {
            signUpPwLabel.textContent = '';
            return;
          }
          let score = 1;
          if (val.length >= 8 && (/[A-Z]/.test(val) || /[0-9]/.test(val))) score = 2;
          if (val.length >= 10 && /[A-Z]/.test(val) && /[0-9]/.test(val) && /[^A-Za-z0-9]/.test(val)) score = 3;
          const cls = score === 1 ? 'weak' : (score === 2 ? 'fair' : 'strong');
          const txt = score === 1 ? 'Weak' : (score === 2 ? 'Fair' : 'Strong');
          for (let i = 0; i < score; i++) {
            if (pwSegs[i]) pwSegs[i].classList.add(cls);
          }
          signUpPwLabel.textContent = txt;
          signUpPwLabel.className = `small fw-semibold ${score === 1 ? 'text-danger' : (score === 2 ? 'text-warning' : 'text-success')}`;
        });
      }

      // 3. One-Click Quick Login Demo Buttons (for ease of grading and verification)
      document.querySelectorAll('[data-demo-login]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          const roleKey = btn.getAttribute('data-demo-login');
          let creds = null;

          if (roleKey === 'superadmin') {
            creds = { email: 'superadmin@trustvendor.com', password: 'SuperAdmin2026!' };
          } else if (roleKey === 'admin') {
            creds = { email: 'admin@trustvendor.com', password: 'Admin2026!' };
          } else if (roleKey === 'manager') {
            creds = { email: 'manager@trustvendor.com', password: 'Manager2026!' };
          } else if (roleKey === 'vendor-approved') {
            creds = { email: 'vendor@apexlogistics.com', password: 'Vendor2026!' };
          } else if (roleKey === 'vendor-pending') {
            creds = { email: 'newvendor@cloudscale.io', password: 'Vendor2026!' };
          }

          if (creds) {
            try {
              const res = await window.PortalAuth.signInWithEmailAndPassword(creds.email, creds.password);
              window.PortalUI.showSuccessToast(`Signed in as ${res.user.name || res.user.email} (${res.user.role.toUpperCase()})`, 'Session Initialized');
            } catch (err) {
              window.PortalUI.showErrorToast(err.message, 'Login Failed');
            }
          }
        });
      });
    },

    handleSignOut() {
      localStorage.removeItem('tv_vendor_draft');
      if (window.PortalUI && window.PortalUI.state && window.PortalUI.state.form) {
        window.PortalUI.state.form.currentStep = 1;
        window.PortalUI.state.form.selectedCategory = 'Logistics / Freight';
        window.PortalUI.state.form.uploadedDocuments = {};
        window.PortalUI.state.form.isEinVerified = false;
      }
      const onboardingForm = document.getElementById('vendorOnboardingForm');
      if (onboardingForm) onboardingForm.classList.remove('was-validated');
      window.PortalAuth.signOut();
      window.PortalUI.showToast('You have been signed out safely.', 'info', 'Session Ended');
    },

    /* =========================================================================
       3. PENDING APPROVAL HOLDING SCREEN
       ========================================================================= */

    renderPendingHoldingScreen(user) {
      const emailEl = document.getElementById('pendingUserEmail');
      const nameEl = document.getElementById('pendingUserName');
      const roleEl = document.getElementById('pendingUserRole');
      const companyEl = document.getElementById('pendingUserCompany');
      const approverEl = document.getElementById('pendingApproverInfo');
      const dateEl = document.getElementById('pendingSubmitDate');

      if (emailEl) emailEl.textContent = user.email;
      if (nameEl) nameEl.textContent = user.name || 'N/A';
      if (roleEl) roleEl.textContent = user.role.toUpperCase();
      if (companyEl) {
        companyEl.textContent = (user.role === 'vendor' && user.targetCompanyName)
          ? `${user.company} (Under: ${user.targetCompanyName})`
          : (user.company || 'N/A');
      }
      if (dateEl) dateEl.textContent = user.createdAt ? new Date(user.createdAt).toLocaleString() : 'Just now';

      if (approverEl) {
        approverEl.textContent = `Awaiting approval from: ${user.assignedApproverRole ? user.assignedApproverRole.toUpperCase() : 'MANAGEMENT'} (${user.assignedApproverEmail || 'Chain of Command'})`;
      }

      // Check Status Button
      const checkBtn = document.getElementById('btnPendingCheckStatus');
      if (checkBtn) {
        checkBtn.onclick = () => {
          const refreshed = window.LocalDB.getUserById(user.uid);
          if (refreshed && refreshed.status === 'APPROVED') {
            window.PortalUI.showSuccessToast('Congratulations! Your account has been approved.', 'Access Granted');
            window.PortalAuth.currentUser = refreshed;
            sessionStorage.setItem('portal_active_user', JSON.stringify(refreshed));
            this.routeBasedOnAuth(refreshed);
          } else {
            window.PortalUI.showToast('Your account is still awaiting administrative approval.', 'warning', 'Pending Review');
          }
        };
      }
    },

    renderRejectedHoldingScreen(user) {
      const pendingCard = document.getElementById('pendingHoldingCard');
      if (pendingCard) {
        pendingCard.innerHTML = `
          <div class="card-body p-4 text-center">
            <div class="mb-3">
              <i class="bi bi-x-octagon-fill text-danger fs-1"></i>
            </div>
            <h3 class="h4 fw-bold text-dark mb-2">Registration Not Approved</h3>
            <p class="text-muted small mb-3">
              Your registration application was reviewed and rejected by corporate administration.
            </p>
            <div class="alert alert-danger border border-danger-subtle text-start small mb-4">
              <strong>Rejection Reason:</strong> ${user.rejectionReason || 'Compliance documentation mismatch or administrative decision.'}
            </div>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-action-logout>
              Return to Login
            </button>
          </div>
        `;
      }
    },

    renderSuspendedHoldingScreen(user) {
      const pendingCard = document.getElementById('pendingHoldingCard');
      if (pendingCard) {
        pendingCard.innerHTML = `
          <div class="card-body p-4 text-center">
            <div class="mb-3">
              <i class="bi bi-pause-circle-fill text-warning fs-1"></i>
            </div>
            <h3 class="h4 fw-bold text-dark mb-2">Account Temporarily Suspended</h3>
            <p class="text-muted small mb-4">
              Your account (${user.email}) has been placed on administrative hold by higher authority. Contact your assigned supervisor (${user.assignedApproverEmail || 'Corporate Administration'}) for reinstatement.
            </p>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-action-logout>
              Return to Login
            </button>
          </div>
        `;
      }
    },

    refreshActiveRoleViews() {
      const cur = window.PortalAuth ? window.PortalAuth.getCurrentUser() : null;
      if (!cur) return;
      if (cur.role === 'superadmin') this.renderSuperAdminDashboard();
      else if (cur.role === 'admin') this.renderAdminDashboard();
      else if (cur.role === 'manager') this.renderManagerWorkspace();
      else if (cur.role === 'vendor') this.renderVendorWorkspace(cur);
    },

    /* =========================================================================
       4. SUPER ADMIN DASHBOARD & JUNIOR HIERARCHY / AUDIT LEDGER
       ========================================================================= */

    renderSuperAdminDashboard() {
      const allUsers = window.LocalDB.getUsers();
      const pendingAdmins = allUsers.filter(u => u.role === 'admin' && u.status === 'PENDING_APPROVAL');
      const approvedStaff = allUsers.filter(u => (u.role === 'admin' || u.role === 'manager') && u.status === 'APPROVED');
      const auditLogs = window.LocalDB.getAuditLogs();

      // Update KPI cards
      const kpiPendingEl = document.getElementById('superAdminKpiPending');
      const kpiStaffEl = document.getElementById('superAdminKpiStaff');
      const kpiAuditsEl = document.getElementById('superAdminKpiAudits');

      if (kpiPendingEl) kpiPendingEl.textContent = pendingAdmins.length;
      if (kpiStaffEl) kpiStaffEl.textContent = approvedStaff.length;
      if (kpiAuditsEl) kpiAuditsEl.textContent = auditLogs.length;

      // Render Admin Approval Queue Table
      const tableBody = document.getElementById('superAdminQueueTableBody');
      if (tableBody) {
        if (pendingAdmins.length === 0) {
          tableBody.innerHTML = `
            <tr>
              <td colspan="5" class="text-center py-4 text-muted small">
                <i class="bi bi-check2-circle text-success fs-4 d-block mb-1"></i>
                No pending Admin approval requests. All administrative accounts are in good standing.
              </td>
            </tr>
          `;
        } else {
          let html = '';
          pendingAdmins.forEach(u => {
            html += `
              <tr>
                <td>
                  <div class="fw-semibold text-dark">${u.name || 'Admin Candidate'}</div>
                  <div class="text-muted small">${u.email}</div>
                </td>
                <td><span class="badge bg-primary-subtle border">${u.company || 'Operations'}</span></td>
                <td><span class="text-muted small tv-mono">${new Date(u.createdAt).toLocaleDateString()}</span></td>
                <td><span class="status-badge status-badge-pending">Awaiting Root Approval</span></td>
                <td class="text-end">
                  <div class="d-inline-flex gap-1">
                    <button type="button" class="btn btn-sm btn-outline-success btn-action-approve-user" data-uid="${u.uid}">
                      <i class="bi bi-check-lg me-1" aria-hidden="true"></i> Approve
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger btn-action-reject-user" data-uid="${u.uid}">
                      <i class="bi bi-x-lg me-1" aria-hidden="true"></i> Reject
                    </button>
                  </div>
                </td>
              </tr>
            `;
          });
          tableBody.innerHTML = html;
        }
      }

      // Render Approved Enterprise Companies Registry
      const compTbody = document.getElementById('superAdminCompaniesTableBody');
      const compCountBadge = document.getElementById('superAdminCompanyCountBadge');
      const companies = window.LocalDB.getCompanies() || [];
      const activeCompCount = companies.filter(c => c.status === 'APPROVED').length;
      if (compCountBadge) compCountBadge.textContent = `${activeCompCount} Active`;

      if (compTbody) {
        if (!companies.length) {
          compTbody.innerHTML = '<tr><td colspan="5" class="text-center py-3 text-muted small">No registered companies yet. Approve an Operations Admin registration above to create one.</td></tr>';
        } else {
          compTbody.innerHTML = companies.map(c => {
            const mgrCount = allUsers.filter(u => u.role === 'manager' && u.companyId === c.id).length;
            const venCount = allUsers.filter(u => u.role === 'vendor' && u.companyId === c.id).length;
            const statusBadge = c.status === 'APPROVED'
              ? '<span class="status-badge status-badge-approved">Approved / Active</span>'
              : '<span class="tier-badge tier-badge-2">Inactive</span>';
            return `
              <tr>
                <td><strong class="text-dark">${c.name}</strong><br><small class="text-muted tv-mono">${c.id}</small></td>
                <td><span class="small">${c.ownerAdminEmail || 'N/A'}</span></td>
                <td><span class="small text-muted tv-mono">${mgrCount} Manager(s) · ${venCount} Vendor(s)</span></td>
                <td><span class="small text-muted tv-mono">${c.approvedAt ? new Date(c.approvedAt).toLocaleDateString() : 'N/A'}</span></td>
                <td>${statusBadge}</td>
              </tr>
            `;
          }).join('');
        }
      }

      // Render Super Admin Junior Users Directory (admin, manager, vendor) & System Audit Ledger
      const saSearch = (document.getElementById('saUsersSearch')?.value || '').trim().toLowerCase();
      const saRoleFilter = document.getElementById('saUsersRoleFilter')?.value || 'all';
      this.renderJuniorUsersTable('superAdminUsersTableBody', 'superadmin', saSearch, saRoleFilter, null);

      const saAuditQuery = (document.getElementById('saAuditSearch')?.value || '').trim().toLowerCase();
      this.renderAuditLogsTable('superAdminAuditTableBody', null, saAuditQuery, null);
    },

    /* =========================================================================
       5. OPERATIONS ADMIN DASHBOARD (Strictly Scoped to Admin's Approved Company)
       ========================================================================= */

    renderAdminDashboard() {
      const curUser = window.PortalAuth.getCurrentUser();
      const companyId = curUser ? curUser.companyId : null;
      const companyBadge = document.getElementById('adminCompanyBadge');
      if (companyBadge) {
        companyBadge.textContent = curUser && (curUser.company || curUser.targetCompanyName)
          ? `Company: ${curUser.company || curUser.targetCompanyName}`
          : 'Unassigned Company';
      }

      const allUsers = window.LocalDB.getUsers();
      const pendingManagers = allUsers.filter(u => u.role === 'manager' && u.status === 'PENDING_APPROVAL' && (!companyId || u.companyId === companyId));
      const pendingVendors = allUsers.filter(u => u.role === 'vendor' && u.status === 'PENDING_APPROVAL' && (!companyId || u.companyId === companyId));

      const kpiMgrEl = document.getElementById('adminKpiPendingManagers');
      const kpiVenEl = document.getElementById('adminKpiPendingVendors');
      if (kpiMgrEl) kpiMgrEl.textContent = pendingManagers.length;
      if (kpiVenEl) kpiVenEl.textContent = pendingVendors.length;

      // Render Manager Queue Table
      const mgrTableBody = document.getElementById('adminManagerQueueTableBody');
      if (mgrTableBody) {
        if (pendingManagers.length === 0) {
          mgrTableBody.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-muted small">No pending manager applications for your company.</td></tr>`;
        } else {
          let html = '';
          pendingManagers.forEach(u => {
            html += `
              <tr>
                <td><strong>${u.name}</strong><br><small class="text-muted">${u.email}</small></td>
                <td>${u.company || 'Procurement Unit'}</td>
                <td><small class="tv-mono text-muted">${new Date(u.createdAt).toLocaleDateString()}</small></td>
                <td><span class="status-badge status-badge-pending">Pending Review</span></td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-success btn-action-approve-user me-1" data-uid="${u.uid}">Approve</button>
                  <button type="button" class="btn btn-sm btn-outline-danger btn-action-reject-user" data-uid="${u.uid}">Reject</button>
                </td>
              </tr>
            `;
          });
          mgrTableBody.innerHTML = html;
        }
      }

      // Render Vendor Queue Table
      const venTableBody = document.getElementById('adminVendorQueueTableBody');
      if (venTableBody) {
        if (pendingVendors.length === 0) {
          venTableBody.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-muted small">No pending vendor applications for your company.</td></tr>`;
        } else {
          let html = '';
          pendingVendors.forEach(u => {
            html += `
              <tr>
                <td><strong>${u.company || u.name}</strong><br><small class="text-muted">${u.email}</small></td>
                <td><span class="badge bg-primary-subtle border">${u.category || 'General'}</span></td>
                <td><small class="tv-mono text-muted">${new Date(u.createdAt).toLocaleDateString()}</small></td>
                <td><span class="status-badge status-badge-pending">Pending Verification</span></td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-success btn-action-approve-user me-1" data-uid="${u.uid}">Approve</button>
                  <button type="button" class="btn btn-sm btn-outline-danger btn-action-reject-user" data-uid="${u.uid}">Reject</button>
                </td>
              </tr>
            `;
          });
          venTableBody.innerHTML = html;
        }
      }

      // Render Admin Junior Users Directory (strictly scoped to Admin's companyId) & Operational Audit Logs
      const admSearch = (document.getElementById('admUsersSearch')?.value || '').trim().toLowerCase();
      const admRoleFilter = document.getElementById('admUsersRoleFilter')?.value || 'all';
      this.renderJuniorUsersTable('adminUsersTableBody', 'admin', admSearch, admRoleFilter, companyId || '__unassigned__');

      const admAuditQuery = (document.getElementById('admAuditSearch')?.value || '').trim().toLowerCase();
      this.renderAuditLogsTable('adminAuditTableBody', ['admin', 'manager', 'vendor'], admAuditQuery, companyId || '__unassigned__');
    },

    bindApprovalQueueActions() {
      let pendingRejectUid = null;
      const rejectModalEl = document.getElementById('accountRejectModal');
      const rejectReasonInput = document.getElementById('accountRejectReasonInput');
      const btnConfirmReject = document.getElementById('btnConfirmAccountReject');

      const refreshCurrentRoleQueue = () => {
        const cur = window.PortalAuth.getCurrentUser();
        if (cur && cur.role === 'superadmin') this.renderSuperAdminDashboard();
        if (cur && cur.role === 'admin') this.renderAdminDashboard();
        if (cur && cur.role === 'manager') this.renderManagerWorkspace();
      };

      // Event delegation on document for approve / reject buttons
      document.addEventListener('click', (e) => {
        const approveBtn = e.target.closest('.btn-action-approve-user');
        if (approveBtn) {
          const uid = approveBtn.getAttribute('data-uid');
          try {
            window.PortalAuth.approveAccount(uid);
            window.PortalUI.showSuccessToast('User account approved and unlocked successfully.', 'Approval Confirmed');
            refreshCurrentRoleQueue();
          } catch (err) {
            window.PortalUI.showErrorToast(err.message, 'Approval Failed');
          }
          return;
        }

        const rejectBtn = e.target.closest('.btn-action-reject-user');
        if (rejectBtn) {
          pendingRejectUid = rejectBtn.getAttribute('data-uid');
          if (rejectModalEl && typeof bootstrap !== 'undefined') {
            if (rejectReasonInput) {
              rejectReasonInput.value = '';
              rejectReasonInput.classList.remove('is-invalid');
            }
            bootstrap.Modal.getOrCreateInstance(rejectModalEl).show();
            setTimeout(() => rejectReasonInput && rejectReasonInput.focus(), 200);
          }
        }
      });

      if (btnConfirmReject) {
        btnConfirmReject.addEventListener('click', () => {
          if (!pendingRejectUid) return;
          const reason = rejectReasonInput ? rejectReasonInput.value.trim() : '';
          if (!reason) {
            if (rejectReasonInput) {
              rejectReasonInput.classList.add('is-invalid');
              rejectReasonInput.focus();
            }
            return;
          }
          try {
            window.PortalAuth.rejectAccount(pendingRejectUid, reason);
            window.PortalUI.showToast('Account application rejected with formal justification.', 'danger', 'Rejection Recorded');
            pendingRejectUid = null;
            if (rejectModalEl && typeof bootstrap !== 'undefined') {
              bootstrap.Modal.getOrCreateInstance(rejectModalEl).hide();
            }
            refreshCurrentRoleQueue();
          } catch (err) {
            window.PortalUI.showErrorToast(err.message, 'Rejection Failed');
          }
        });
      }
    },

    /* =========================================================================
       6. MANAGER WORKSPACE & REQUIREMENT BUILDER PERSISTENCE
       ========================================================================= */

    renderManagerWorkspace() {
      const curUser = window.PortalAuth.getCurrentUser();
      const companyId = curUser ? (curUser.companyId || '__unassigned__') : '__unassigned__';
      const mgrCompBadge = document.getElementById('managerCompanyBadge');
      if (mgrCompBadge) {
        mgrCompBadge.textContent = curUser && (curUser.targetCompanyName || curUser.company)
          ? `Company: ${curUser.targetCompanyName || curUser.company}`
          : '';
      }

      // 1. Refresh ONLY this company's vendor records in UI table, KPIs & charts
      const companyVendors = window.LocalDB.getVendorsForCompany(companyId);
      if (window.PortalUI && typeof window.PortalUI.refreshUIWithVendors === 'function') {
        window.PortalUI.refreshUIWithVendors(companyVendors);
      } else if (window.PortalUI && typeof window.PortalUI.renderVendorTable === 'function') {
        window.PortalUI.renderVendorTable(companyVendors);
      }

      // 2. Render Manager's Pending Vendor Approval Queue (Stage 2 - Scoped to companyId)
      const allUsers = window.LocalDB.getUsers();
      const pendingVendors = allUsers.filter(u => u.role === 'vendor' && u.status === 'PENDING_APPROVAL' && u.companyId === companyId);
      const queueContainer = document.getElementById('managerPendingVendorsTableBody');
      const badgeCount = document.getElementById('managerPendingVendorCountBadge');

      if (badgeCount) badgeCount.textContent = pendingVendors.length;

      if (queueContainer) {
        if (pendingVendors.length === 0) {
          queueContainer.innerHTML = `
            <tr>
              <td colspan="5" class="text-center py-3 text-muted small">
                <i class="bi bi-check2-circle text-success me-1"></i> No vendor registrations pending manager approval for your company.
              </td>
            </tr>
          `;
        } else {
          let html = '';
          pendingVendors.forEach(v => {
            html += `
              <tr>
                <td><strong>${v.company || v.name}</strong><br><small class="text-muted">${v.email}</small></td>
                <td><span class="badge bg-primary-subtle border">${v.category || 'General'}</span></td>
                <td><small class="tv-mono text-muted">${new Date(v.createdAt).toLocaleDateString()}</small></td>
                <td><span class="status-badge status-badge-pending">Stage 1 · Pending Approval</span></td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-success btn-action-approve-user me-1" data-uid="${v.uid}">
                    <i class="bi bi-unlock me-1" aria-hidden="true"></i> Approve &amp; Unlock
                  </button>
                  <button type="button" class="btn btn-sm btn-outline-danger btn-action-reject-user" data-uid="${v.uid}">
                    <i class="bi bi-x-circle me-1" aria-hidden="true"></i> Reject
                  </button>
                </td>
              </tr>
            `;
          });
          queueContainer.innerHTML = html;
        }
      }

      // 3. Populate Manager's Managed Vendor Accounts Directory (Scoped to companyId)
      const mgrVendorSearch = (document.getElementById('mgrVendorUsersSearch')?.value || '').trim().toLowerCase();
      this.renderJuniorUsersTable('managerVendorsUsersTableBody', 'manager', mgrVendorSearch, 'vendor', companyId);

      // 4. Populate Manager Requirement Builder Form with company's schema
      this.populateManagerRequirementForm();

      // 5. Trigger Automated Expiration Toast Alert Engine (Week 3 Deliverable)
      if (window.PortalUI && typeof window.PortalUI.runAutomatedExpirationAlertScanner === 'function') {
        setTimeout(() => window.PortalUI.runAutomatedExpirationAlertScanner(), 1000);
      }
    },

    /* =========================================================================
       6B. JUNIOR ROLE MANAGEMENT (EDIT / REASSIGN / REMOVE / PROVISION) & AUDIT
       ========================================================================= */

    renderJuniorUsersTable(tbodyId, actorRole, searchQuery = '', roleFilter = 'all', scopeCompanyId = null) {
      const tbody = document.getElementById(tbodyId);
      if (!tbody) return;

      const allowedRoles = window.PortalAuth.getManagedJuniorRoles(actorRole);
      let users = (window.LocalDB.getUsers() || []).filter(u => allowedRoles.includes(u.role));

      if (scopeCompanyId) {
        users = users.filter(u => u.companyId === scopeCompanyId);
      }
      if (roleFilter && roleFilter !== 'all') {
        users = users.filter(u => u.role === roleFilter);
      }
      if (searchQuery) {
        users = users.filter(u =>
          (u.name && u.name.toLowerCase().includes(searchQuery)) ||
          (u.email && u.email.toLowerCase().includes(searchQuery)) ||
          (u.company && u.company.toLowerCase().includes(searchQuery)) ||
          (u.targetCompanyName && u.targetCompanyName.toLowerCase().includes(searchQuery))
        );
      }

      if (users.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" class="text-center py-4 text-muted small">
              No matching junior accounts found.
            </td>
          </tr>
        `;
        return;
      }

      const roleBadgeMap = {
        admin: '<span class="badge bg-primary-subtle border">Operations Admin</span>',
        manager: '<span class="badge bg-primary-subtle border">Procurement Manager</span>',
        vendor: '<span class="badge bg-primary-subtle border">External Vendor</span>'
      };

      const statusBadgeMap = {
        APPROVED: '<span class="status-badge status-badge-approved">Approved</span>',
        PENDING_APPROVAL: '<span class="status-badge status-badge-pending">Pending</span>',
        SUSPENDED: '<span class="tier-badge tier-badge-2">Suspended</span>',
        REJECTED: '<span class="status-badge status-badge-blocked">Rejected</span>'
      };

      tbody.innerHTML = users.map(u => {
        const supervisor = u.assignedApproverEmail || u.assignedApprover || 'Unassigned';
        const tenantInfo = (u.role === 'vendor' && u.targetCompanyName)
          ? `<div class="text-muted" style="font-size:0.74rem;"><i class="bi bi-building me-1" aria-hidden="true"></i>Under: ${u.targetCompanyName}</div>`
          : '';
        return `
          <tr>
            <td>
              <div class="fw-semibold text-dark">${u.name || 'Unnamed User'}</div>
              <div class="text-muted small">${u.email}</div>
            </td>
            <td>${roleBadgeMap[u.role] || u.role}</td>
            <td>
              <div class="small text-dark">${u.company || 'N/A'}</div>
              ${tenantInfo}
              ${u.category ? `<div class="text-muted" style="font-size:0.74rem;">${u.category}</div>` : ''}
            </td>
            <td><span class="small text-muted">${supervisor}</span></td>
            <td>${statusBadgeMap[u.status] || u.status}</td>
            <td class="text-end">
              <div class="d-inline-flex gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary btn-edit-junior-user" data-uid="${u.uid}" title="Edit user details & status">
                  Edit
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary btn-reassign-junior-user" data-uid="${u.uid}" title="Reassign reporting supervisor">
                  Reassign
                </button>
                <button type="button" class="btn btn-sm btn-outline-danger btn-delete-junior-user" data-uid="${u.uid}" aria-label="Remove ${u.name || u.email}" title="Remove account">
                  <i class="bi bi-trash" aria-hidden="true"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    },

    bindJuniorUserManagement() {
      const targetCompanyGroup = document.getElementById('manageUserTargetCompanyGroup');
      const targetCompanySelect = document.getElementById('manageUserTargetCompany');
      const roleSelect = document.getElementById('manageUserRole');

      const syncTargetCompanyAndSupervisors = (targetRole, selectedCompanyId = '', selectedSupervisorEmail = '') => {
        const curUser = window.PortalAuth.getCurrentUser();
        const isSuperAdmin = curUser && curUser.role === 'superadmin';
        const showCompanyPicker = isSuperAdmin && targetRole !== 'admin';

        if (targetCompanyGroup) targetCompanyGroup.classList.toggle('d-none', !showCompanyPicker);
        if (targetCompanySelect) {
          targetCompanySelect.required = showCompanyPicker;
          if (showCompanyPicker) {
            const approvedComps = window.LocalDB.getApprovedCompanies() || [];
            targetCompanySelect.innerHTML = approvedComps.length
              ? approvedComps.map(c => `<option value="${c.id}" ${c.id === selectedCompanyId ? 'selected' : ''}>${c.name}</option>`).join('')
              : '<option value="">No Approved Companies</option>';
          }
        }

        const effectiveCompId = targetRole === 'admin'
          ? null
          : (isSuperAdmin ? (targetCompanySelect ? targetCompanySelect.value : selectedCompanyId) : (curUser ? curUser.companyId : null));

        const companyInputEl = document.getElementById('manageUserCompany');
        if (companyInputEl && showCompanyPicker && targetRole === 'manager' && targetCompanySelect && targetCompanySelect.selectedIndex >= 0) {
          companyInputEl.value = targetCompanySelect.options[targetCompanySelect.selectedIndex].text || '';
        }

        const supSelect = document.getElementById('manageUserSupervisor');
        if (supSelect) {
          const eligible = window.PortalAuth.getEligibleSupervisors(targetRole, effectiveCompId);
          supSelect.innerHTML = eligible.map(sup => {
            const isMatch = selectedSupervisorEmail && sup.email.toLowerCase() === selectedSupervisorEmail.toLowerCase();
            return `<option value="${sup.email}" ${isMatch ? 'selected' : ''}>${sup.name} (${sup.email} • ${sup.role.toUpperCase()})</option>`;
          }).join('');
        }
      };

      if (roleSelect) {
        roleSelect.addEventListener('change', () => {
          syncTargetCompanyAndSupervisors(roleSelect.value);
        });
      }
      if (targetCompanySelect) {
        targetCompanySelect.addEventListener('change', () => {
          syncTargetCompanyAndSupervisors(roleSelect ? roleSelect.value : 'vendor', targetCompanySelect.value);
        });
      }

      // Open Modal Helper
      const openModal = (mode, uid = null, focusFieldId = null) => {
        const curUser = window.PortalAuth.getCurrentUser();
        if (!curUser) return;
        const allowedRoles = window.PortalAuth.getManagedJuniorRoles(curUser.role);
        if (!allowedRoles.length) return;

        const modalEl = document.getElementById('manageUserModal');
        const titleEl = document.getElementById('manageUserModalLabel');
        const uidInput = document.getElementById('manageUserUid');
        const nameInput = document.getElementById('manageUserName');
        const emailInput = document.getElementById('manageUserEmail');
        const companyInput = document.getElementById('manageUserCompany');
        const categoryInput = document.getElementById('manageUserCategory');
        const statusSelect = document.getElementById('manageUserStatus');
        const pwdGroup = document.getElementById('manageUserPasswordGroup');
        const pwdInput = document.getElementById('manageUserPassword');
        const form = document.getElementById('manageUserForm');

        if (form) form.classList.remove('was-validated');

        const roleLabelMap = {
          admin: 'Operations Admin',
          manager: 'Procurement Manager',
          vendor: 'External Vendor'
        };

        if (roleSelect) {
          roleSelect.innerHTML = allowedRoles.map(r => `<option value="${r}">${roleLabelMap[r] || r}</option>`).join('');
        }

        if (mode === 'create') {
          if (titleEl) titleEl.innerHTML = '<i class="bi bi-person-plus me-2 text-dark" aria-hidden="true"></i> Provision Junior User Account';
          if (uidInput) uidInput.value = '';
          if (nameInput) nameInput.value = '';
          if (emailInput) {
            emailInput.value = '';
            emailInput.readOnly = false;
          }
          if (companyInput) {
            companyInput.value = (curUser.role !== 'superadmin' && allowedRoles[0] === 'manager')
              ? (curUser.company || '')
              : '';
          }
          if (statusSelect) statusSelect.value = 'APPROVED';
          if (roleSelect) roleSelect.value = allowedRoles[allowedRoles.length - 1];
          if (pwdGroup) pwdGroup.classList.remove('d-none');
          if (pwdInput) {
            pwdInput.value = '';
            pwdInput.required = true;
          }
          syncTargetCompanyAndSupervisors(roleSelect ? roleSelect.value : 'vendor', curUser.companyId || '', curUser.email);
        } else {
          const target = window.LocalDB.getUserById(uid);
          if (!target) return;
          if (titleEl) {
            titleEl.innerHTML = mode === 'reassign'
              ? `<i class="bi bi-diagram-3 me-2 text-dark" aria-hidden="true"></i> Reassign Supervisor: ${target.name}`
              : `<i class="bi bi-person-gear me-2 text-dark" aria-hidden="true"></i> Edit Account: ${target.name}`;
          }
          if (uidInput) uidInput.value = target.uid;
          if (nameInput) nameInput.value = target.name || '';
          if (emailInput) {
            emailInput.value = target.email || '';
            emailInput.readOnly = true;
          }
          if (companyInput) companyInput.value = target.company || '';
          if (categoryInput && target.category) categoryInput.value = target.category;
          if (roleSelect) roleSelect.value = target.role;
          if (statusSelect) statusSelect.value = target.status || 'APPROVED';
          if (pwdGroup) pwdGroup.classList.add('d-none');
          if (pwdInput) pwdInput.required = false;

          syncTargetCompanyAndSupervisors(target.role, target.companyId || '', target.assignedApproverEmail || target.assignedApprover || '');
        }

        if (modalEl && typeof bootstrap !== 'undefined') {
          bootstrap.Modal.getOrCreateInstance(modalEl).show();
          if (focusFieldId) {
            setTimeout(() => {
              const targetEl = document.getElementById(focusFieldId);
              if (targetEl) targetEl.focus();
            }, 220);
          }
        }
      };

      // Provision buttons per role
      ['btnSaAddUser', 'btnAdmAddUser', 'btnMgrAddUser'].forEach(btnId => {
        const btn = document.getElementById(btnId);
        if (btn) {
          btn.addEventListener('click', () => openModal('create', null, 'manageUserName'));
        }
      });

      // Delegated row actions: Edit, Reassign, Delete
      document.addEventListener('click', (e) => {
        const editBtn = e.target.closest('.btn-edit-junior-user');
        if (editBtn) {
          openModal('edit', editBtn.getAttribute('data-uid'), 'manageUserName');
          return;
        }

        const reassignBtn = e.target.closest('.btn-reassign-junior-user');
        if (reassignBtn) {
          openModal('reassign', reassignBtn.getAttribute('data-uid'), 'manageUserSupervisor');
          return;
        }

        const delBtn = e.target.closest('.btn-delete-junior-user');
        if (delBtn) {
          const uid = delBtn.getAttribute('data-uid');
          const target = window.LocalDB.getUserById(uid);
          if (!target) return;

          this.openConfirmModal({
            title: 'Remove Junior Account',
            message: `Permanently remove "${target.name}" (${target.email}) [${target.role.toUpperCase()}] from the platform? Any linked vendor compliance dossier or admin company will be updated.`,
            confirmLabel: 'Remove Account',
            confirmBtnClass: 'btn-danger',
            onConfirm: () => {
              try {
                window.PortalAuth.deleteManagedUser(uid);
                window.PortalUI.showToast(`Removed account "${target.email}".`, 'info', 'Account Removed');
                this.refreshActiveRoleViews();
              } catch (err) {
                window.PortalUI.showErrorToast(err.message, 'Removal Failed');
              }
            }
          });
        }
      });

      // Form Submit: Create or Update/Reassign
      const manageForm = document.getElementById('manageUserForm');
      if (manageForm) {
        manageForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!manageForm.checkValidity()) {
            manageForm.classList.add('was-validated');
            return;
          }

          const uid = document.getElementById('manageUserUid')?.value.trim();
          const payload = {
            name: document.getElementById('manageUserName')?.value.trim(),
            email: document.getElementById('manageUserEmail')?.value.trim(),
            company: document.getElementById('manageUserCompany')?.value.trim(),
            targetCompanyId: targetCompanySelect ? targetCompanySelect.value : '',
            category: document.getElementById('manageUserCategory')?.value,
            role: document.getElementById('manageUserRole')?.value,
            status: document.getElementById('manageUserStatus')?.value,
            assignedApproverEmail: document.getElementById('manageUserSupervisor')?.value,
            password: document.getElementById('manageUserPassword')?.value
          };

          try {
            if (uid) {
              window.PortalAuth.updateManagedUser(uid, payload);
              window.PortalUI.showSuccessToast(`Updated user "${payload.email}" (${payload.role.toUpperCase()}).`, 'User Saved');
            } else {
              await window.PortalAuth.createManagedUser(payload);
              window.PortalUI.showSuccessToast(`Provisioned ${payload.role.toUpperCase()} account "${payload.email}".`, 'User Provisioned');
            }
            const modalEl = document.getElementById('manageUserModal');
            if (modalEl && typeof bootstrap !== 'undefined') {
              bootstrap.Modal.getOrCreateInstance(modalEl).hide();
            }
            this.refreshActiveRoleViews();
          } catch (err) {
            window.PortalUI.showErrorToast(err.message, 'User Save Failed');
          }
        });
      }

      // Live search & filter inputs
      ['saUsersSearch', 'saUsersRoleFilter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(id.includes('Filter') ? 'change' : 'input', () => this.renderSuperAdminDashboard());
      });
      ['admUsersSearch', 'admUsersRoleFilter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(id.includes('Filter') ? 'change' : 'input', () => this.renderAdminDashboard());
      });
      const mgrSearch = document.getElementById('mgrVendorUsersSearch');
      if (mgrSearch) {
        mgrSearch.addEventListener('input', () => {
          const curUser = window.PortalAuth.getCurrentUser();
          this.renderJuniorUsersTable('managerVendorsUsersTableBody', 'manager', mgrSearch.value.trim().toLowerCase(), 'vendor', curUser ? curUser.companyId : '__unassigned__');
        });
      }
    },

    renderAuditLogsTable(tbodyId, roleScope = null, searchQuery = '', scopeCompanyId = null) {
      const tbody = document.getElementById(tbodyId);
      if (!tbody) return;

      let logs = window.LocalDB.getAuditLogs() || [];
      if (scopeCompanyId) {
        logs = logs.filter(l => l.companyId === scopeCompanyId);
      }
      if (Array.isArray(roleScope)) {
        logs = logs.filter(l => roleScope.includes(l.role));
      }
      if (searchQuery) {
        logs = logs.filter(l =>
          (l.actor && l.actor.toLowerCase().includes(searchQuery)) ||
          (l.action && l.action.toLowerCase().includes(searchQuery)) ||
          (l.targetId && l.targetId.toLowerCase().includes(searchQuery))
        );
      }

      if (!logs.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted small">No audit entries match the current filter.</td></tr>';
        return;
      }

      tbody.innerHTML = logs.slice(0, 100).map(l => `
        <tr>
          <td class="small text-muted text-nowrap tv-mono" style="font-size: 0.78rem;">${new Date(l.timestamp).toLocaleString()}</td>
          <td class="small fw-semibold text-dark">${l.actor || 'System'}</td>
          <td><span class="badge bg-primary-subtle border tv-mono">${(l.role || 'system').toUpperCase()}</span></td>
          <td class="small text-dark">${l.action}</td>
          <td><code class="small tv-mono text-dark">${l.targetId || 'N/A'}</code></td>
        </tr>
      `).join('');
    },

    bindAuditLogControls() {
      const exportLogsCSV = (logs, filenamePrefix) => {
        const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'Target ID'];
        const rows = logs.map(l => [
          `"${l.timestamp || ''}"`,
          `"${(l.actor || '').replace(/"/g, '""')}"`,
          `"${l.role || ''}"`,
          `"${(l.action || '').replace(/"/g, '""')}"`,
          `"${l.targetId || ''}"`
        ].join(','));
        const csv = [headers.join(','), ...rows].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        window.PortalUI.showSuccessToast(`Exported ${logs.length} audit events to CSV.`, 'Audit Export Ready');
      };

      const saAuditSearch = document.getElementById('saAuditSearch');
      if (saAuditSearch) {
        saAuditSearch.addEventListener('input', () => {
          this.renderAuditLogsTable('superAdminAuditTableBody', null, saAuditSearch.value.trim().toLowerCase(), null);
        });
      }
      const btnSaExportAudit = document.getElementById('btnSaExportAudit');
      if (btnSaExportAudit) {
        btnSaExportAudit.addEventListener('click', () => exportLogsCSV(window.LocalDB.getAuditLogs(), 'System_Audit_Logs'));
      }

      const admAuditSearch = document.getElementById('admAuditSearch');
      if (admAuditSearch) {
        admAuditSearch.addEventListener('input', () => {
          const cur = window.PortalAuth.getCurrentUser();
          this.renderAuditLogsTable('adminAuditTableBody', ['admin', 'manager', 'vendor'], admAuditSearch.value.trim().toLowerCase(), cur ? cur.companyId : '__unassigned__');
        });
      }
      const btnAdmExportAudit = document.getElementById('btnAdmExportAudit');
      if (btnAdmExportAudit) {
        btnAdmExportAudit.addEventListener('click', () => {
          const cur = window.PortalAuth.getCurrentUser();
          const cid = cur ? cur.companyId : '__unassigned__';
          const opsLogs = (window.LocalDB.getAuditLogs() || []).filter(l => ['admin', 'manager', 'vendor'].includes(l.role) && l.companyId === cid);
          exportLogsCSV(opsLogs, 'Company_Audit_Logs');
        });
      }
    },

    bindSystemSettingsModal() {
      const settingsModal = document.getElementById('systemSettingsModal');
      const settingsForm = document.getElementById('systemSettingsForm');
      if (!settingsModal || !settingsForm) return;

      const hydrateSettingsForm = () => {
        const s = window.LocalDB.getSystemSettings();
        const companyEl = document.getElementById('settingCompanyName');
        const expiryEl = document.getElementById('settingExpiryDays');
        const maxSizeEl = document.getElementById('settingMaxFileSize');
        const delayEl = document.getElementById('settingToastDelay');
        const cascadeEl = document.getElementById('settingExpiredCascade');
        const enableToastEl = document.getElementById('settingEnableExpiryToasts');

        if (companyEl) companyEl.value = s.companyName || 'TrustVendor Global Inc.';
        if (expiryEl) expiryEl.value = String(s.expiryWarningDays || 30);
        if (maxSizeEl) maxSizeEl.value = String(s.maxFileSizeMB || 5);
        if (delayEl) delayEl.value = String(s.toastDelayMs || 4500);
        if (cascadeEl) cascadeEl.checked = s.enforceExpiredCascade !== false;
        if (enableToastEl) enableToastEl.checked = s.enableExpiryToasts !== false;
      };

      settingsModal.addEventListener('show.bs.modal', hydrateSettingsForm);

      settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const updates = {
          companyName: (document.getElementById('settingCompanyName')?.value || '').trim() || 'TrustVendor Global Inc.',
          expiryWarningDays: parseInt(document.getElementById('settingExpiryDays')?.value || '30', 10),
          maxFileSizeMB: parseInt(document.getElementById('settingMaxFileSize')?.value || '5', 10),
          toastDelayMs: parseInt(document.getElementById('settingToastDelay')?.value || '4500', 10),
          enforceExpiredCascade: !!document.getElementById('settingExpiredCascade')?.checked,
          enableExpiryToasts: !!document.getElementById('settingEnableExpiryToasts')?.checked
        };

        window.LocalDB.updateSystemSettings(updates);
        const curUser = window.PortalAuth.getCurrentUser();
        window.LocalDB.addAuditLog(
          curUser ? curUser.email : 'Administrator',
          curUser ? curUser.role : 'admin',
          'Updated Editable System Governance Settings',
          'SYSTEM_SETTINGS',
          updates
        );

        // Apply updated settings immediately to UI tables, KPIs & charts (scoped by company)
        window.dispatchEvent(new CustomEvent('localdb:state-imported'));
        this.refreshActiveRoleViews();

        window.PortalUI.showSuccessToast('System governance settings saved and applied.', 'Settings Updated');
        if (typeof bootstrap !== 'undefined') {
          bootstrap.Modal.getOrCreateInstance(settingsModal).hide();
        }
      });
    },

    openConfirmModal({ title = 'Confirm Action', message = 'Are you sure?', confirmLabel = 'Confirm', confirmBtnClass = 'btn-danger', onConfirm }) {
      const modalEl = document.getElementById('confirmActionModal');
      if (!modalEl || typeof bootstrap === 'undefined') {
        if (typeof onConfirm === 'function') onConfirm();
        return;
      }

      const titleEl = document.getElementById('confirmActionModalLabel');
      const bodyEl = document.getElementById('confirmActionModalBody');
      const proceedBtn = document.getElementById('btnConfirmActionProceed');

      if (titleEl) titleEl.textContent = title;
      if (bodyEl) bodyEl.textContent = message;
      if (proceedBtn) {
        proceedBtn.textContent = confirmLabel;
        proceedBtn.className = `btn btn-sm ${confirmBtnClass}`;
        proceedBtn.onclick = () => {
          bootstrap.Modal.getOrCreateInstance(modalEl).hide();
          if (typeof onConfirm === 'function') onConfirm();
        };
      }

      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    },

    bindManagerRequirementBuilder() {
      const form = document.getElementById('managerRequirementForm');
      const btnAddDocType = document.getElementById('btnAddCustomDocType');
      const customDocList = document.getElementById('customDocTypesList');

      if (btnAddDocType && customDocList) {
        btnAddDocType.addEventListener('click', () => {
          const rowId = 'doc_type_' + Date.now();
          const rowHtml = `
            <div class="input-group input-group-sm mb-2 custom-doc-type-row" id="${rowId}">
              <span class="input-group-text"><i class="bi bi-file-earmark-text" aria-hidden="true"></i></span>
              <input type="text" class="form-control custom-doc-title-input" placeholder="e.g. ISO 27001 Certification, GST Certificate..." aria-label="Custom Document Title" required>
              <div class="input-group-text">
                <input class="form-check-input mt-0 custom-doc-mandatory-check" type="checkbox" checked title="Is Mandatory?" aria-label="Mandatory document">
                <span class="ms-1 small">Mandatory</span>
              </div>
              <button class="btn btn-outline-danger btn-remove-custom-doc" type="button" data-remove-row="${rowId}" aria-label="Remove document requirement">
                <i class="bi bi-trash" aria-hidden="true"></i>
              </button>
            </div>
          `;
          customDocList.insertAdjacentHTML('beforeend', rowHtml);
        });

        customDocList.addEventListener('click', (e) => {
          const removeBtn = e.target.closest('.btn-remove-custom-doc');
          if (!removeBtn) return;
          const rowId = removeBtn.getAttribute('data-remove-row');
          if (rowId) document.getElementById(rowId)?.remove();
        });
      }

      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const docCountInput = document.getElementById('reqDocCountInput');
          const deadlineInput = document.getElementById('reqSubmissionDeadline');

          if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
          }

          // Gather custom document types from DOM
          const docRows = document.querySelectorAll('.custom-doc-type-row');
          const customDocumentTypes = [];

          docRows.forEach((row, idx) => {
            const titleInput = row.querySelector('.custom-doc-title-input');
            const mandCheck = row.querySelector('.custom-doc-mandatory-check');
            if (titleInput && titleInput.value.trim()) {
              customDocumentTypes.push({
                id: 'req_doc_' + idx,
                title: titleInput.value.trim(),
                mandatory: mandCheck ? mandCheck.checked : true,
                description: 'Manager-mandated compliance verification requirement.'
              });
            }
          });

          const newSchema = {
            requiredDocCount: parseInt(docCountInput ? docCountInput.value : 3, 10),
            submissionDeadline: deadlineInput ? deadlineInput.value : window.LocalDB.getDefaultDeadlineDate(14),
            customDocumentTypes: customDocumentTypes
          };

          const curUser = window.PortalAuth.getCurrentUser();
          const cid = curUser ? curUser.companyId : null;
          window.LocalDB.saveRequirementSchema(newSchema, cid);
          window.PortalUI.showSuccessToast('Company compliance requirements published successfully.', 'Policy Updated');
        });
      }
    },

    populateManagerRequirementForm() {
      const curUser = window.PortalAuth.getCurrentUser();
      const cid = curUser ? curUser.companyId : null;
      const schema = window.LocalDB.getRequirementSchema(cid);
      const docCountInput = document.getElementById('reqDocCountInput');
      const deadlineInput = document.getElementById('reqSubmissionDeadline');
      const customDocList = document.getElementById('customDocTypesList');

      if (docCountInput) docCountInput.value = schema.requiredDocCount || 3;
      if (deadlineInput) deadlineInput.value = schema.submissionDeadline || window.LocalDB.getDefaultDeadlineDate(14);

      if (customDocList) {
        let html = '';
        (schema.customDocumentTypes || []).forEach((doc, idx) => {
          const rowId = 'doc_type_saved_' + idx;
          html += `
            <div class="input-group input-group-sm mb-2 custom-doc-type-row" id="${rowId}">
              <span class="input-group-text"><i class="bi bi-file-earmark-text" aria-hidden="true"></i></span>
              <input type="text" class="form-control custom-doc-title-input" value="${doc.title}" aria-label="Custom Document Title" required>
              <div class="input-group-text">
                <input class="form-check-input mt-0 custom-doc-mandatory-check" type="checkbox" ${doc.mandatory ? 'checked' : ''} title="Is Mandatory?" aria-label="Mandatory document">
                <span class="ms-1 small">Mandatory</span>
              </div>
              <button class="btn btn-outline-danger btn-remove-custom-doc" type="button" data-remove-row="${rowId}" aria-label="Remove document requirement">
                <i class="bi bi-trash" aria-hidden="true"></i>
              </button>
            </div>
          `;
        });
        customDocList.innerHTML = html;
      }
    },

    /* =========================================================================
       7. VENDOR WORKSPACE, STRICT UID ISOLATION & DYNAMIC DOM UPLOADS
       ========================================================================= */

    /**
     * Renders External Vendor workspace with strict data isolation
     * @param {object} user 
     */
    renderVendorWorkspace(user) {
      console.log('🔒 Enforcing strict vendor UID data isolation for:', user.uid);

      const targetCompBadge = document.getElementById('vendorTargetCompanyBadge');
      if (targetCompBadge) {
        targetCompBadge.textContent = user.targetCompanyName
          ? `Supplying: ${user.targetCompanyName}`
          : '';
      }

      // 1. Fetch only this vendor's data
      const vendorRecord = window.LocalDB.getVendorByUserId(user.uid) || {
        id: user.vendorId || 'VEN-NEW',
        companyId: user.companyId || null,
        targetCompanyName: user.targetCompanyName || '',
        name: user.company || user.name,
        category: user.category || 'Logistics / Freight',
        email: user.email,
        phone: user.phone || '',
        docs: [],
        progressPercent: 0
      };

      // 2. Pre-fill ALL company profile & attestation fields with vendor's own details
      const nameInput = document.getElementById('vendorLegalName');
      const emailInput = document.getElementById('vendorEmail');
      const phoneInput = document.getElementById('vendorPhone');
      const categorySelect = document.getElementById('vendorCategory');
      const einInput = document.getElementById('vendorEin');
      const einBadge = document.getElementById('einStatusBadge');
      const dbaInput = document.getElementById('vendorDba');
      const addressInput = document.getElementById('vendorAddress');
      const signatoryInput = document.getElementById('signatoryName');
      const certifyCheck = document.getElementById('certifyAgreement');

      if (nameInput) nameInput.value = vendorRecord.name || '';
      if (emailInput) emailInput.value = vendorRecord.email || user.email || '';
      if (phoneInput) phoneInput.value = vendorRecord.phone || user.phone || '';
      if (categorySelect && vendorRecord.category) categorySelect.value = vendorRecord.category;
      if (einInput) einInput.value = vendorRecord.ein || '';
      if (dbaInput) dbaInput.value = vendorRecord.dba || '';
      if (addressInput) addressInput.value = vendorRecord.address || '';
      if (signatoryInput) signatoryInput.value = vendorRecord.signatory || '';
      if (certifyCheck) certifyCheck.checked = !!(vendorRecord.signatory || vendorRecord.status === 'Approved');

      if (window.PortalUI && window.PortalUI.state && window.PortalUI.state.form) {
        window.PortalUI.state.form.selectedCategory = vendorRecord.category || 'Logistics / Freight';
        window.PortalUI.state.form.isEinVerified = !!vendorRecord.ein;
        window.PortalUI.state.form.uploadedDocuments = {};
      }
      if (einBadge) {
        if (vendorRecord.ein) {
          einBadge.className = 'badge bg-success-subtle text-success border border-success-subtle py-1 px-2 mt-1 d-inline-block';
          einBadge.innerHTML = '<i class="bi bi-check-circle-fill text-success me-1"></i> Format Valid (IRS Syntax)';
        } else {
          einBadge.className = 'd-none';
          einBadge.innerHTML = '';
        }
      }
      if (window.PortalUI && typeof window.PortalUI.setStep === 'function') {
        window.PortalUI.setStep(1);
      }

      // 3. Render submission deadline banner & active countdown timer from TARGET COMPANY'S schema
      const schema = window.LocalDB.getRequirementSchema(user.companyId || vendorRecord.companyId || null);
      this.startDeadlineCountdown(schema.submissionDeadline);

      // 4. Generate dynamic document upload slots based on Manager's requirement schema
      this.generateDynamicUploadSlotsFromSchema(schema, vendorRecord);

      // 5. Update deterministic progress bar calculation (single source of truth in PortalUI)
      if (window.PortalUI && typeof window.PortalUI.recalculateProgress === 'function') {
        window.PortalUI.recalculateProgress();
      }

      // 6. If vendor has existing submitted data, populate status tracker immediately
      if (window.PortalUI && typeof window.PortalUI.updateVendorStatusTracker === 'function') {
        window.PortalUI.updateVendorStatusTracker(vendorRecord);
      }
    },

    /**
     * Active countdown timer towards Manager-specified submission deadline
     * @param {string} deadlineDateStr 
     */
    startDeadlineCountdown(deadlineDateStr) {
      if (this.activeCountdownInterval) clearInterval(this.activeCountdownInterval);

      const banner = document.getElementById('vendorDeadlineBanner');
      const textEl = document.getElementById('vendorCountdownText');
      if (!banner || !textEl) return;

      banner.classList.remove('d-none');

      const updateTimer = () => {
        const target = new Date(deadlineDateStr + 'T23:59:59').getTime();
        const now = new Date().getTime();
        const diff = target - now;

        if (diff <= 0) {
          textEl.innerHTML = `<strong class="text-danger">Submission Deadline Expired on ${deadlineDateStr}</strong>`;
          banner.className = 'alert alert-danger border-danger d-flex align-items-center gap-3 mb-4';
          return;
        }

        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);

        let urgencyClass = 'alert-info';
        if (days <= 2) {
          urgencyClass = 'alert-danger';
        } else if (days <= 7) {
          urgencyClass = 'alert-warning';
        }

        banner.className = `alert ${urgencyClass} d-flex align-items-center gap-3 mb-4`;
        textEl.innerHTML = `
          <span class="fw-semibold">Compliance Submission Deadline:</span> <span class="tv-mono">${deadlineDateStr}</span>
          <span class="badge bg-primary ms-2 tv-mono">${days}d ${hours}h ${minutes}m ${seconds}s remaining</span>
        `;
      };

      updateTimer();
      this.activeCountdownInterval = setInterval(updateTimer, 1000);
    },

    /**
     * Dynamic DOM Generator that spawns matching upload slots based on Manager's schema
     * @param {object} schema 
     * @param {object} vendorRecord 
     */
    generateDynamicUploadSlotsFromSchema(schema, vendorRecord) {
      const container = document.getElementById('dynamicDocsContainer');
      if (!container) return;

      const docsToRender = schema.customDocumentTypes || [];
      const uploadedMap = {};
      (vendorRecord.docs || []).forEach(d => {
        uploadedMap[d.docId] = d;
      });

      const minDate = (window.PortalUI && typeof window.PortalUI.getTodayDateString === 'function')
        ? window.PortalUI.getTodayDateString()
        : new Date().toLocaleDateString('en-CA');

      const settings = (window.LocalDB && typeof window.LocalDB.getSystemSettings === 'function')
        ? window.LocalDB.getSystemSettings()
        : { maxFileSizeMB: 5 };
      const maxMB = parseInt(settings.maxFileSizeMB || 5, 10);

      let html = `
        <div class="border rounded-3 small text-muted mb-4 p-3 d-flex flex-wrap align-items-center justify-content-between gap-2" style="background-color: var(--tv-bg); border-color: var(--tv-border) !important;">
          <div>
            <i class="bi bi-info-circle text-dark me-2" aria-hidden="true"></i>
            <strong class="text-dark">Manager Compliance Policy:</strong> Minimum <strong class="tv-mono text-dark">${schema.requiredDocCount}</strong> valid PDFs required (Max ${maxMB}MB each). Quota-safe metadata extraction active.
          </div>
          <span class="badge bg-primary-subtle border tv-mono">${docsToRender.length} Slots</span>
        </div>
      `;

      docsToRender.forEach(req => {
        const existingDoc = uploadedMap[req.id];
        const isRevision = existingDoc && existingDoc.docStatus === 'Revision Requested';
        const hasUploaded = !!existingDoc && !isRevision;

        let rowCardClass = '';
        let iconBgClass = 'bg-light text-dark border';
        let iconClass = 'bi-file-earmark-pdf';

        if (isRevision) {
          rowCardClass = 'is-expired';
          iconBgClass = 'bg-danger-subtle text-danger border border-danger-subtle';
          iconClass = 'bi-exclamation-triangle';
        } else if (hasUploaded) {
          rowCardClass = 'is-uploaded';
          iconBgClass = 'bg-success-subtle text-success border border-success-subtle';
          iconClass = 'bi-file-earmark-check';
        }

        // Keep PortalUI state synchronized with pre-existing uploads
        if (existingDoc && window.PortalUI && window.PortalUI.state && window.PortalUI.state.form) {
          window.PortalUI.state.form.uploadedDocuments[req.id] = window.PortalUI.state.form.uploadedDocuments[req.id] || {};
          if (existingDoc.docName) window.PortalUI.state.form.uploadedDocuments[req.id].name = existingDoc.docName;
          if (existingDoc.size) window.PortalUI.state.form.uploadedDocuments[req.id].size = existingDoc.size;
          if (existingDoc.expDate) window.PortalUI.state.form.uploadedDocuments[req.id].expiryDate = existingDoc.expDate;
        }

        html += `
          <div class="document-upload-row ${rowCardClass}" id="docRow_${req.id}">
            <div class="row align-items-center g-3">
              <div class="col-lg-5">
                <div class="d-flex align-items-start gap-3">
                  <div class="doc-icon-wrapper ${iconBgClass} d-inline-flex align-items-center justify-content-center rounded-2 flex-shrink-0 mt-1" style="width: 38px; height: 38px;">
                    <i class="bi ${iconClass} fs-5" aria-hidden="true"></i>
                  </div>
                  <div>
                    <h6 class="fw-semibold text-dark mb-0">${req.title}</h6>
                    <small class="text-muted d-block">${req.description || 'Mandatory compliance documentation'}</small>
                    ${req.mandatory ? '<span class="tier-badge tier-badge-1 mt-2" style="font-size:0.68rem;">Mandatory</span>' : '<span class="tier-badge tier-badge-3 mt-2" style="font-size:0.68rem;">Optional</span>'}
                    ${isRevision ? `
                      <div class="alert alert-danger py-2 px-3 small mt-2 mb-0" id="revisionAlert_${req.id}">
                        <div class="fw-semibold text-danger"><i class="bi bi-arrow-repeat me-1" aria-hidden="true"></i> Re-upload Requested by Manager</div>
                        <div>${existingDoc.revisionReason || 'Document requires re-submission with corrected details.'}</div>
                      </div>
                    ` : ''}
                  </div>
                </div>
              </div>

              <!-- Quota-Safe PDF File Input -->
              <div class="col-sm-6 col-lg-4">
                <label for="fileInput_${req.id}" class="form-label small fw-medium mb-1">
                  ${hasUploaded ? 'Replace PDF' : 'Upload PDF'} <span class="text-muted">(&lt; ${maxMB}MB)</span>
                </label>
                <input type="file"
                       class="form-control form-control-sm quota-safe-pdf-input"
                       id="fileInput_${req.id}"
                       data-doc-id="${req.id}"
                       data-doc-key="${req.id}"
                       data-doc-title="${req.title}"
                       data-mandatory="${req.mandatory}"
                       accept=".pdf,application/pdf"
                       ${(req.mandatory && (!hasUploaded || isRevision)) ? 'required' : ''}>
                <div class="small mt-1 text-muted file-meta-feedback" id="metaFeedback_${req.id}">
                  ${isRevision ? `<span class="text-danger fw-medium"><i class="bi bi-arrow-repeat me-1" aria-hidden="true"></i> Upload replacement PDF (Prev: ${existingDoc.docName || 'PDF'})</span>` : (hasUploaded ? `<span class="text-success fw-medium"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i> ${existingDoc.docName} (${existingDoc.size})</span>` : 'Accepted: .pdf (metadata only)')}
                </div>
              </div>

              <!-- Expiry Date Picker -->
              <div class="col-sm-6 col-lg-3">
                <label for="expiryDate_${req.id}" class="form-label small fw-medium mb-1">
                  Expiration Date <span class="text-danger">*</span>
                </label>
                <input type="date"
                       class="form-control form-control-sm doc-expiry-input"
                       id="expiryDate_${req.id}"
                       name="expiry_${req.id}"
                       data-doc-id="${req.id}"
                       data-doc-key="${req.id}"
                       value="${existingDoc ? existingDoc.expDate : ''}"
                       min="${minDate}"
                       ${req.mandatory ? 'required' : ''}>
                <div class="invalid-feedback">Must be a valid future expiration date.</div>
              </div>
            </div>
          </div>
        `;
      });

      container.innerHTML = html;
      this.bindQuotaSafeUploadsAndProgress();
    },

    /* =========================================================================
       8. QUOTA-SAFE PDF METADATA EXTRACTION & DETERMINISTIC PROGRESS MATH
       ========================================================================= */

    bindQuotaSafeUploadsAndProgress() {
      // 1. Quota-Safe PDF Input change listener
      document.querySelectorAll('.quota-safe-pdf-input').forEach(input => {
        input.onchange = (e) => {
          const file = e.target.files[0];
          const docId = input.getAttribute('data-doc-id');
          const docTitle = input.getAttribute('data-doc-title');
          const feedbackEl = document.getElementById(`metaFeedback_${docId}`);
          const rowEl = document.getElementById(`docRow_${docId}`);

          if (!file) return;

          // Enforce .pdf validation & configurable maxFileSizeMB limit
          const settings = window.LocalDB.getSystemSettings();
          const maxMB = parseInt(settings.maxFileSizeMB || 5, 10);
          const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
          if (!isPdf) {
            window.PortalUI.showErrorToast('Action Required: Please attach a valid .pdf document format.', 'Invalid File Format');
            input.value = '';
            if (feedbackEl) feedbackEl.innerHTML = '<span class="text-danger fw-bold"><i class="bi bi-x-circle me-1"></i> Invalid format. Only .pdf accepted.</span>';
            return;
          }
          if (file.size > maxMB * 1024 * 1024) {
            window.PortalUI.showErrorToast(`File exceeds maximum upload limit of ${maxMB} MB configured in System Settings.`, 'File Too Large');
            input.value = '';
            if (feedbackEl) feedbackEl.innerHTML = `<span class="text-danger fw-bold"><i class="bi bi-x-circle me-1"></i> Exceeds ${maxMB} MB limit.</span>`;
            return;
          }

          // QUOTA-SAFE METADATA EXTRACTION
          // Does NOT store binary base64 string in localStorage to respect client storage limit
          const fileSizeKB = (file.size / 1024).toFixed(1) + ' KB';
          const uploadTimestamp = new Date().toISOString();
          const expiryInput = document.getElementById(`expiryDate_${docId}`);
          const expDate = expiryInput ? expiryInput.value : '';

          const docMetadata = {
            docId: docId,
            docName: file.name,
            size: fileSizeKB,
            mimeType: 'application/pdf',
            uploadTimestamp: uploadTimestamp,
            expDate: expDate,
            docStatus: 'Pending Review',
            revisionReason: ''
          };

          // Keep window.PortalUI.state.form.uploadedDocuments synchronized
          if (window.PortalUI && window.PortalUI.state && window.PortalUI.state.form) {
            window.PortalUI.state.form.uploadedDocuments[docId] = window.PortalUI.state.form.uploadedDocuments[docId] || {};
            window.PortalUI.state.form.uploadedDocuments[docId].name = file.name;
            window.PortalUI.state.form.uploadedDocuments[docId].size = fileSizeKB;
            window.PortalUI.state.form.uploadedDocuments[docId].type = 'application/pdf';
            window.PortalUI.state.form.uploadedDocuments[docId].uploadDate = uploadTimestamp;
            if (expDate) {
              window.PortalUI.state.form.uploadedDocuments[docId].expiryDate = expDate;
            }
          }

          input.classList.remove('is-invalid');
          input.classList.add('is-valid');

          // Save into active vendor state
          const curUser = window.PortalAuth.getCurrentUser();
          if (curUser) {
            let vendor = window.LocalDB.getVendorByUserId(curUser.uid);
            if (vendor) {
              vendor.docs = vendor.docs || [];
              const idx = vendor.docs.findIndex(d => d.docId === docId);
              if (idx >= 0) {
                vendor.docs[idx] = { ...vendor.docs[idx], ...docMetadata };
              } else {
                vendor.docs.push(docMetadata);
              }
              window.LocalDB.saveVendor(vendor);
            }
          }

          if (feedbackEl) {
            feedbackEl.innerHTML = `<span class="text-success fw-bold"><i class="bi bi-check-circle-fill me-1"></i> ${file.name} (${fileSizeKB}) - Quota-Safe Certified</span>`;
          }
          if (rowEl) {
            rowEl.classList.remove('is-expired');
            rowEl.classList.add('is-uploaded');
            const iconWrapper = rowEl.querySelector('.doc-icon-wrapper');
            if (iconWrapper) {
              iconWrapper.className = 'doc-icon-wrapper bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center justify-content-center rounded-2 flex-shrink-0 mt-1';
              iconWrapper.innerHTML = '<i class="bi bi-file-earmark-check fs-5" aria-hidden="true"></i>';
            }
            const revAlert = document.getElementById(`revisionAlert_${docId}`);
            if (revAlert) revAlert.remove();
          }

          window.PortalUI.showSuccessToast(`Quota-safe certificate metadata extracted: ${file.name} (${fileSizeKB})`, 'Document Uploaded');

          if (window.PortalUI && typeof window.PortalUI.recalculateProgress === 'function') {
            window.PortalUI.recalculateProgress();
          }
        };
      });

      // 2. Expiry date inputs
      document.querySelectorAll('.doc-expiry-input').forEach(input => {
        const handleExpiryChange = () => {
          const docId = input.getAttribute('data-doc-id') || input.getAttribute('data-doc-key');
          const expiryVal = input.value ? input.value.trim() : '';

          if (docId && window.PortalUI && window.PortalUI.state && window.PortalUI.state.form) {
            window.PortalUI.state.form.uploadedDocuments[docId] = window.PortalUI.state.form.uploadedDocuments[docId] || {};
            window.PortalUI.state.form.uploadedDocuments[docId].expiryDate = expiryVal;
          }

          const curUser = window.PortalAuth ? window.PortalAuth.getCurrentUser() : null;
          if (curUser && window.LocalDB) {
            let vendor = window.LocalDB.getVendorByUserId(curUser.uid);
            if (vendor) {
              vendor.docs = vendor.docs || [];
              let doc = vendor.docs.find(d => d.docId === docId);
              if (doc) {
                doc.expDate = expiryVal;
              } else if (expiryVal) {
                vendor.docs.push({
                  docId: docId,
                  docName: '',
                  size: '',
                  expDate: expiryVal,
                  docStatus: 'Pending Review'
                });
              }
              window.LocalDB.saveVendor(vendor);
            }
          }

          if (expiryVal) {
            const isExpired = (window.PortalUI && typeof window.PortalUI.isDateExpired === 'function')
              ? window.PortalUI.isDateExpired(expiryVal)
              : false;

            if (isExpired) {
              input.setCustomValidity('Must be a valid future expiration date.');
              input.classList.add('is-invalid');
              input.classList.remove('is-valid');
            } else {
              input.setCustomValidity('');
              input.classList.remove('is-invalid');
              input.classList.add('is-valid');
            }
          } else {
            input.classList.remove('is-valid');
            if (input.required) {
              input.setCustomValidity('Must be a valid future expiration date.');
              input.classList.add('is-invalid');
            } else {
              input.setCustomValidity('');
              input.classList.remove('is-invalid');
            }
          }

          if (window.PortalUI && typeof window.PortalUI.recalculateProgress === 'function') {
            window.PortalUI.recalculateProgress();
          }
        };

        input.onchange = handleExpiryChange;
        input.oninput = handleExpiryChange;
      });

      // 3. Form input live triggers for deterministic progress calculation
      const form = document.getElementById('vendorOnboardingForm');
      if (form) {
        form.oninput = () => {
          if (window.PortalUI && typeof window.PortalUI.recalculateProgress === 'function') {
            window.PortalUI.recalculateProgress();
          }
        };
      }
    },

    /* =========================================================================
       9. LOCALDB JSON STATE IMPORT & EXPORT
       ========================================================================= */

    bindLocalDBStateExportImport() {
      // Export JSON State Button
      const btnExportJSON = document.getElementById('btnExportLocalDBJSON');
      if (btnExportJSON) {
        btnExportJSON.onclick = (e) => {
          e.preventDefault();
          window.LocalDB.downloadStateExportFile();
          window.PortalUI.showSuccessToast('Database backup exported and downloaded.', 'State Backup Generated');
        };
      }

      // Import JSON State File Input
      const inputImportJSON = document.getElementById('inputImportLocalDBJSON');
      if (inputImportJSON) {
        inputImportJSON.onchange = (e) => {
          const file = e.target.files[0];
          if (!file) return;

          const reader = new FileReader();
          reader.onload = (event) => {
            try {
              const jsonContent = event.target.result;
              const success = window.LocalDB.importStateJSON(jsonContent);
              if (success) {
                window.PortalUI.showSuccessToast('Database backup restored successfully across all partitions!', 'Database Restored');
                setTimeout(() => window.location.reload(), 1200);
              } else {
                window.PortalUI.showErrorToast('Failed to parse state backup. Invalid JSON format.', 'Import Error');
              }
            } catch (err) {
              window.PortalUI.showErrorToast(err.message, 'Import Error');
            }
          };
          reader.readAsText(file);
        };
      }

      // Reset to Default Factory Seed (uses Bootstrap confirm modal, zero native confirm)
      const btnResetDB = document.getElementById('btnResetLocalDBToSeed');
      if (btnResetDB) {
        btnResetDB.onclick = () => {
          this.openConfirmModal({
            title: 'Reset Database to Factory Defaults',
            message: 'Are you sure you want to reset the database to factory defaults? All custom users, vendor dossiers, settings, and audit logs will be replaced.',
            confirmLabel: 'Reset Database',
            confirmBtnClass: 'btn-danger',
            onConfirm: () => {
              window.LocalDB.resetToDefault();
              window.PortalUI.showToast('Database reset to factory initial defaults.', 'info', 'Database Reset');
              setTimeout(() => window.location.reload(), 800);
            }
          });
        };
      }
    },

    /* =========================================================================
       10. TEAMMATE EVENT BRIDGE (LocalDB persistence & UI synchronization)
       ========================================================================= */

    bindTeammateEventBridge() {
      // Form submit from wizard -> persist into LocalDB
      window.addEventListener('vendor:form-submit', (e) => {
        const vendorData = e.detail;
        console.log('💾 Persisting vendor submission to LocalDB vendors_db:', vendorData);

        const curUser = window.PortalAuth.getCurrentUser();
        if (curUser) {
          vendorData.userId = curUser.uid;
        }

        window.LocalDB.saveVendor(vendorData);
        window.LocalDB.addAuditLog(
          curUser ? curUser.email : 'Vendor',
          'vendor',
          'Submitted Vendor Onboarding Dossier',
          vendorData.id,
          { status: vendorData.status, category: vendorData.category }
        );
      });

      // Vendor Approved by Manager
      window.addEventListener('vendor:approve', (e) => {
        const { vendorId } = e.detail;
        const curUser = window.PortalAuth.getCurrentUser();

        window.LocalDB.updateVendor(vendorId, {
          status: 'Approved',
          tier: 'Tier 3',
          approvedBy: curUser ? curUser.email : 'Procurement Manager',
          approvedAt: new Date().toISOString()
        });

        window.LocalDB.addAuditLog(
          curUser ? curUser.email : 'Procurement Manager',
          'manager',
          'Approved Vendor Dossier',
          vendorId
        );
      });

      // Vendor Rejected by Manager
      window.addEventListener('vendor:reject', (e) => {
        const { vendorId, rejectionReason } = e.detail;
        const curUser = window.PortalAuth.getCurrentUser();

        window.LocalDB.updateVendor(vendorId, {
          status: 'Blocked',
          tier: 'Tier 1',
          rejectionReason: rejectionReason,
          rejectedBy: curUser ? curUser.email : 'Procurement Manager',
          rejectedAt: new Date().toISOString()
        });

        window.LocalDB.addAuditLog(
          curUser ? curUser.email : 'Procurement Manager',
          'manager',
          'Rejected Vendor Dossier',
          vendorId,
          { reason: rejectionReason }
        );
      });

      // Mock EIN verification event -> cache result
      window.addEventListener('vendor:ein-verified', (e) => {
        const { ein, verificationResult } = e.detail;
        if (ein && verificationResult) {
          window.LocalDB.setMockCache(`ein:${ein}`, verificationResult);
        }
      });
    }
  };

  // Initialize App on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => App.init());
  } else {
    App.init();
  }

  window.TrustVendorApp = App;

})(window, document);
