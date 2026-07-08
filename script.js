/**
 * Employee Verification Portal
 * Sanax Tech Pvt. Ltd.
 * 
 * Production-ready modular JavaScript codebase.
 */

// ==========================================================================
// Security & Fraud Detection State
// ==========================================================================
const SecuritySystem = {
    getFailedAttempts() {
        try {
            return JSON.parse(localStorage.getItem('sanax_failed_attempts')) || [];
        } catch (e) {
            return [];
        }
    },

    saveFailedAttempts(attempts) {
        try {
            localStorage.setItem('sanax_failed_attempts', JSON.stringify(attempts));
        } catch (e) {
            console.warn('Unable to save failed attempts:', e);
        }
    },

    getLockoutTime() {
        try {
            return parseInt(localStorage.getItem('sanax_lockout_until'), 10) || 0;
        } catch (e) {
            return 0;
        }
    },

    setLockoutTime(timestamp) {
        try {
            localStorage.setItem('sanax_lockout_until', timestamp.toString());
        } catch (e) {
            console.warn('Unable to set lockout time:', e);
        }
    },

    clearLockoutTime() {
        try {
            localStorage.removeItem('sanax_lockout_until');
        } catch (e) {
            console.warn('Unable to clear lockout time:', e);
        }
    },

    logFailedAttempt(id) {
        const now = Date.now();
        let attempts = this.getFailedAttempts();
        
        // Clean attempts older than 1 hour to prevent bloat
        attempts = attempts.filter(attempt => now - attempt.timestamp < 3600000);
        
        attempts.push({
            id: id,
            timestamp: now
        });
        
        this.saveFailedAttempts(attempts);
    },

    getFailedCountForId(id) {
        const attempts = this.getFailedAttempts();
        const normalizedId = id.trim().toLowerCase();
        return attempts.filter(attempt => attempt.id.toLowerCase() === normalizedId).length;
    },

    getUniqueFailedIdsCount() {
        const attempts = this.getFailedAttempts();
        const uniqueIds = new Set(attempts.map(attempt => attempt.id.toLowerCase()));
        return uniqueIds.size;
    },

    getTotalFailedCount() {
        return this.getFailedAttempts().length;
    },

    clearAttempts() {
        try {
            localStorage.removeItem('sanax_failed_attempts');
        } catch (e) {
            console.warn('Unable to clear attempts:', e);
        }
    }
};

// ==========================================================================
// Data Layer - EmployeeService (Modular Integration)
// ==========================================================================
const FALLBACK_EMPLOYEES = [
    {
        "id": "STI20260701",
        "name": "Sujal Hadge",
        "role": "Full Stack Developer",
        "domain": "Web Development",
        "joiningDate": "2026-07-01",
        "status": "Active"
    },
    {
        "id": "STI20260702",
        "name": "Om Dhage",
        "role": "Full Stack Developer",
        "domain": "Web Development",
        "joiningDate": "2026-07-01",
        "status": "Active"
    },
    {
        "id": "STI20260703",
        "name": "Muskan Mistry",
        "role": "Full Stack Developer",
        "domain": "Web Development",
        "joiningDate": "2026-07-01",
        "status": "Active"
    },
    {
        "id": "STI20260704",
        "name": "Himanshu Borkar",
        "role": "Frontend Developer",
        "domain": "Web Development",
        "joiningDate": "2026-07-01",
        "status": "Active"
    },
    {
        "id": "STI20260705",
        "name": "Rohan Fasate",
        "role": "Frontend Developer",
        "domain": "Web Development",
        "joiningDate": "2026-07-01",
        "status": "Active"
    }
];

const EmployeeService = {
    cachedEmployees: null,

    /**
     * Loads the database list of employees.
     * Design is modular so this JSON fetch can be replaced with a REST API, Firebase,
     * Supabase, etc. simply by changing this function's internal fetch logic.
     * @returns {Promise<Array>} List of employee objects
     */
    async loadEmployees() {
        if (this.cachedEmployees) {
            return this.cachedEmployees;
        }

        try {
            // Emulating async API response delay for premium loading experience
            await new Promise(resolve => setTimeout(resolve, 800));
            
            // Appending unique timestamp to bypass aggressive Hostinger/browser caching
            const response = await fetch(`data/employees.json?v=${Date.now()}`);
            if (!response.ok) {
                throw new Error(`Failed to load employees database. HTTP status: ${response.status}`);
            }
            this.cachedEmployees = await response.json();
            return this.cachedEmployees;
        } catch (error) {
            console.warn('Error fetching employees database, using fallback data:', error);
            // Fallback to local hardcoded data so the app functions on all environments
            this.cachedEmployees = FALLBACK_EMPLOYEES;
            return this.cachedEmployees;
        }
    },

    /**
     * Query the employees registry for a matching ID.
     * Performs normalize-search (case-insensitive, trims white space).
     * @param {string} id Unique Employee ID to look up
     * @returns {Promise<Object|null>} Matching employee object or null
     */
    async searchEmployee(id) {
        const employees = await this.loadEmployees();
        const normalizedId = id.trim().toLowerCase();
        
        const match = employees.find(employee => employee.id.trim().toLowerCase() === normalizedId);
        return match || null;
    }
};

// ==========================================================================
// Application UI Controller
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    // DOM Cache
    const employeeIdInput = document.getElementById('employeeIdInput');
    const verifyButton = document.getElementById('verifyButton');
    const formatFeedback = document.getElementById('formatFeedback');
    const recentSearchesContainer = document.getElementById('recentSearchesContainer');
    const recentSearchesList = document.getElementById('recentSearchesList');
    const loaderContainer = document.getElementById('loaderContainer');
    const suspiciousActivityBanner = document.getElementById('suspiciousActivityBanner');
    const resultsWrapper = document.getElementById('resultsWrapper');
    
    // Lockout Elements
    const lockoutOverlay = document.getElementById('lockoutOverlay');
    const lockoutTitle = document.getElementById('lockoutTitle');
    const lockoutMessage = document.getElementById('lockoutMessage');
    const countdownSeconds = document.getElementById('countdownSeconds');
    const progressBarFill = document.getElementById('progressBarFill');
    const lockoutActions = document.getElementById('lockoutActions');

    // Load recent searches on bootstrap
    loadRecentSearches();

    // Check for active lockout on page load
    const lockoutUntil = SecuritySystem.getLockoutTime();
    const now = Date.now();
    if (lockoutUntil > now) {
        const remainingSeconds = Math.ceil((lockoutUntil - now) / 1000);
        triggerLockout(remainingSeconds);
    }

    // Check URL parameters / hash for auto-verification (e.g. ?id=STE20260701, ?STE20260701, or #STE20260701)
    let autoId = '';
    
    // 1. Check hash fragment (e.g. #STE20260701)
    if (window.location.hash) {
        autoId = window.location.hash.substring(1);
    }
    
    // 2. Check query parameters
    if (!autoId && window.location.search) {
        const urlParams = new URLSearchParams(window.location.search);
        autoId = urlParams.get('id');
        
        // If no 'id' parameter is found, check if the raw query key is the ID (e.g. ?STI2020XXXX)
        if (!autoId) {
            const keys = Array.from(urlParams.keys());
            if (keys.length > 0 && /^(STE|STI)\d{8}$/i.test(keys[0])) {
                autoId = keys[0];
            }
        }
    }
    
    if (autoId) {
        employeeIdInput.value = autoId.trim().toUpperCase();
        // Trigger input event to run the format validation check
        employeeIdInput.dispatchEvent(new Event('input'));
        // Automatically execute search for URL parameters/hashes
        handleVerification();
    }

    // Event Listeners
    verifyButton.addEventListener('click', handleVerification);
    employeeIdInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            handleVerification();
        }
    });

    // Real-time keystroke visual validation (Active Prompt format helper)
    employeeIdInput.addEventListener('input', () => {
        employeeIdInput.classList.remove('shake-input');
        
        const val = employeeIdInput.value.trim();
        if (!val) {
            hideElement(formatFeedback);
            return;
        }

        const upperVal = val.toUpperCase();
        
        // Validate Prefix progress
        const isPrefixValid = 'STE'.startsWith(upperVal) || 'STI'.startsWith(upperVal) || upperVal.startsWith('STE') || upperVal.startsWith('STI');
        
        if (!isPrefixValid) {
            showElement(formatFeedback);
            formatFeedback.className = 'format-feedback error-message';
            formatFeedback.textContent = 'ID must start with STE or STI (e.g., STI2020XXXX).';
            return;
        }

        if (upperVal.length < 3) {
            showElement(formatFeedback);
            formatFeedback.className = 'format-feedback info-message';
            formatFeedback.textContent = 'Enter prefix STE or STI...';
            return;
        }

        // Validate the digits part
        const prefix = upperVal.substring(0, 3);
        const digits = upperVal.substring(3);

        if (digits.length > 0) {
            const isDigitsOnly = /^\d+$/.test(digits);
            if (!isDigitsOnly) {
                showElement(formatFeedback);
                formatFeedback.className = 'format-feedback error-message';
                formatFeedback.textContent = 'Only digits are allowed after the prefix (e.g., STI2020XXXX).';
                return;
            }
        }

        if (digits.length < 8) {
            const remaining = 8 - digits.length;
            showElement(formatFeedback);
            formatFeedback.className = 'format-feedback info-message';
            formatFeedback.textContent = `Enter ${remaining} more digit${remaining > 1 ? 's' : ''} (e.g., ${prefix}2020XXXX)...`;
            return;
        }

        if (digits.length === 8) {
            showElement(formatFeedback);
            formatFeedback.className = 'format-feedback success-message';
            formatFeedback.textContent = '✓ Valid format. Ready to verify.';
            return;
        }

        if (digits.length > 8) {
            showElement(formatFeedback);
            formatFeedback.className = 'format-feedback error-message';
            formatFeedback.textContent = 'ID must be exactly 11 characters (e.g., STI2020XXXX).';
            return;
        }
    });

    /**
     * Primary handler when user clicks verify or presses Enter.
     */
    async function handleVerification() {
        const inputId = employeeIdInput.value;
        const normalizedId = inputId.trim();

        // 1. Check for Empty Search
        if (!normalizedId) {
            employeeIdInput.classList.add('shake-input');
            displayError("Please enter an Employee or Intern ID.", "warning");
            return;
        }

        // 2. Validate the ID Format (Rule 3 treats malformed IDs as failed attempts)
        const isValidFormat = validateID(normalizedId);
        
        if (!isValidFormat) {
            employeeIdInput.classList.add('shake-input');
            
            // Log as failed attempt for security checks (Rule 3)
            SecuritySystem.logFailedAttempt(normalizedId);
            
            displayError("The entered ID format is incorrect.", "invalid_format");
            
            // Perform Security Assessment
            detectSuspiciousActivity(normalizedId);
            return;
        }

        // Clean previous results
        resultsWrapper.innerHTML = '';
        hideElement(suspiciousActivityBanner);

        // Show spinner
        showLoading();

        try {
            // 3. Query Database / EmployeeService
            const employee = await EmployeeService.searchEmployee(normalizedId);
            hideLoading();

            if (employee) {
                // Success: Display Verified Employee details
                displayVerification(employee);
                // Save ID to recent searches cache (normalize to database casing)
                saveRecentSearch(employee.id);
            } else {
                // Failure: ID is valid format but doesn't exist in registry
                SecuritySystem.logFailedAttempt(normalizedId);
                
                displayError('not_found', 'not_found');
                
                // Perform Security Assessment
                detectSuspiciousActivity(normalizedId);
            }
        } catch (error) {
            hideLoading();
            displayError("A database connection error occurred. Please try again later.", "warning");
        }
    }

    /**
     * Regular Expression Match: ID must match STI followed by 8 digits (STI########).
     * @param {string} id 
     * @returns {boolean}
     */
    function validateID(id) {
        // Allows both STE (Employee) and STI (Intern) prefixes
        const regex = /^(STE|STI)\d{8}$/i;
        return regex.test(id);
    }

    /**
     * Displays a successful verification details card.
     * @param {Object} employee 
     */
    function displayVerification(employee) {
        // Format dates into readable formats (e.g. June 1, 2026)
        const joinDateFormatted = formatDate(employee.joiningDate);
        
        // Timestamp for verification event
        const now = new Date();
        const timestampFormatted = now.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }) + ' ' + now.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });

        // Determine Status badge CSS class
        let statusClass = 'inactive';
        const statusLower = employee.status.toLowerCase();
        if (statusLower === 'active') statusClass = 'active';
        else if (statusLower === 'completed') statusClass = 'completed';
        else if (statusLower === 'terminated') statusClass = 'terminated';

        // Render card
        const idPrefix = employee.id.substring(0, 3).toUpperCase();
        const personnelType = idPrefix === 'STI' ? 'Intern' : 'Employee';

        resultsWrapper.innerHTML = `
            <section class="card glass-card result-card verified-card">
                <div class="watermark">${idPrefix}</div>
                
                <div class="result-status-header verified">
                    <svg class="icon-status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    VERIFIED ${personnelType.toUpperCase()}
                </div>

                <div class="employee-grid">
                    <div class="grid-item grid-item-full">
                        <span class="grid-label">Full Name</span>
                        <span class="grid-value employee-name">${escapeHTML(employee.name)}</span>
                    </div>
                    
                    <div class="grid-item">
                        <span class="grid-label">ID Number</span>
                        <span class="grid-value" id="displayedEmployeeId" style="font-family: monospace; letter-spacing: 0.5px;">${employee.id}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Category</span>
                        <span class="grid-value" style="font-weight: 700; color: var(--accent-blue);">${personnelType}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Current Status</span>
                        <span class="status-badge ${statusClass}">${employee.status}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Role</span>
                        <span class="grid-value">${escapeHTML(employee.role)}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Domain</span>
                        <span class="grid-value">${escapeHTML(employee.domain)}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Joining Date</span>
                        <span class="grid-value">${joinDateFormatted}</span>
                    </div>
                </div>

                <div class="verification-stamp-footer">
                    <div class="stamp-item">
                        <span class="stamp-label">Verified By</span>
                        <span class="stamp-value digital-signature">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                            </svg>
                            Sanax Tech Pvt. Ltd.
                        </span>
                    </div>
                    <div class="stamp-item" style="text-align: right;">
                        <span class="stamp-label">Verified On</span>
                        <span class="stamp-value" style="font-size: 0.85rem; color: var(--text-muted);">${timestampFormatted}</span>
                    </div>
                </div>
            </section>
        `;

        // Auto scroll to details card smoothly
        setTimeout(() => {
            resultsWrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
    }

    /**
     * Displays error card for failed search or invalid validation.
     * @param {string} message 
     * @param {string} errorType Specifies type of error: 'warning', 'invalid_format', or 'not_found'
     */
    function displayError(message, errorType = 'not_found') {
        resultsWrapper.innerHTML = '';
        const section = document.createElement('section');
        section.className = 'card glass-card result-card error-card';

        if (errorType === 'warning') {
            section.style.borderTopColor = 'var(--color-warning)';
            const details = document.createElement('div');
            details.className = 'error-details';

            const shield = document.createElement('div');
            shield.className = 'lockout-shield';
            shield.style.cssText = 'background-color: var(--color-warning-bg); color: var(--color-warning);';
            shield.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 28px; height: 28px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';

            const title = document.createElement('h3');
            title.className = 'error-title';
            title.style.color = 'var(--color-warning)';
            title.textContent = 'Search Input Warning';

            const msg = document.createElement('p');
            msg.className = 'error-message';
            msg.textContent = message;

            details.appendChild(shield);
            details.appendChild(title);
            details.appendChild(msg);
            section.appendChild(details);
        } else if (errorType === 'invalid_format') {
            section.style.borderTopColor = 'var(--color-error)';
            
            const header = document.createElement('div');
            header.className = 'result-status-header error';
            header.innerHTML = '<svg class="icon-status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> INVALID FORMAT';

            const details = document.createElement('div');
            details.className = 'error-details';

            const title = document.createElement('h3');
            title.className = 'error-title';
            title.style.color = 'var(--color-error)';
            title.textContent = 'Format Verification Error';

            const msg = document.createElement('p');
            msg.className = 'error-message';
            msg.textContent = message;

            const hint = document.createElement('p');
            hint.className = 'error-action-text';
            hint.style.color = 'var(--text-muted)';
            hint.textContent = 'The ID must follow the desired format: STE or STI followed by 8 digits (e.g., STI2020XXXX).';

            details.appendChild(title);
            details.appendChild(msg);
            details.appendChild(hint);
            section.appendChild(header);
            section.appendChild(details);
        } else {
            const header = document.createElement('div');
            header.className = 'result-status-header error';
            header.innerHTML = '<svg class="icon-status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> INVALID ID';

            const details = document.createElement('div');
            details.className = 'error-details';

            const msg = document.createElement('p');
            msg.className = 'error-message';
            msg.textContent = 'This ID does not exist in the official records of Sanax Tech Pvt. Ltd.';

            const hint = document.createElement('p');
            hint.className = 'error-action-text';
            hint.style.color = 'var(--text-muted)';
            hint.textContent = 'Please double check the ID or reach out to the organization for assistance.';

            details.appendChild(msg);
            details.appendChild(hint);
            section.appendChild(header);
            section.appendChild(details);
        }

        resultsWrapper.appendChild(section);
        // Auto scroll to card smoothly
        setTimeout(() => {
            resultsWrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
    }

    /**
     * Dynamic state loader toggling
     */
    function showLoading() {
        showElement(loaderContainer);
        // Disable input while running search
        employeeIdInput.disabled = true;
        verifyButton.disabled = true;
    }

    function hideLoading() {
        hideElement(loaderContainer);
        employeeIdInput.disabled = false;
        verifyButton.disabled = false;
        employeeIdInput.focus();
    }

    /**
     * Analyze log to detect client-side fraud and trigger lockouts.
     * @param {string} lastSearchedId 
     */
    function detectSuspiciousActivity(lastSearchedId) {
        const totalFailedCount = SecuritySystem.getTotalFailedCount();
        const uniqueFailedCount = SecuritySystem.getUniqueFailedIdsCount();
        const singleIdFailedCount = SecuritySystem.getFailedCountForId(lastSearchedId);

        // RULE 4: If more than 20 total failed attempts occur, trigger persistent Lockout screen
        if (totalFailedCount > 20) {
            triggerLockout(60); 
            return;
        }

        // RULE 2: If more than 10 unique invalid IDs are searched, trigger 60s Lockout
        if (uniqueFailedCount > 10) {
            triggerLockout(60);
            return;
        }

        // RULE 1: If the same invalid ID is searched more than 3 times, show warning alert banner
        if (singleIdFailedCount > 3) {
            showElement(suspiciousActivityBanner);
        }
    }

    /**
     * Disable input interfaces and display custom overlay lockout warnings.
     * @param {number} durationSeconds 
     */
    function triggerLockout(durationSeconds) {
        // Disables inputs
        employeeIdInput.value = "";
        employeeIdInput.disabled = true;
        verifyButton.disabled = true;
        hideElement(formatFeedback);
        resultsWrapper.innerHTML = "";
        hideElement(suspiciousActivityBanner);

        // Save expiration time to localStorage to prevent refresh bypasses
        const now = Date.now();
        const lockoutExpiration = now + (durationSeconds * 1000);
        SecuritySystem.setLockoutTime(lockoutExpiration);

        // Configure Lockout message
        lockoutTitle.textContent = "⚠ Suspicious Activity Detected";
        lockoutMessage.textContent = "Potential automated verification or brute force attack detected. Verification functionality has been temporarily restricted.";
        showElement(progressBarFill.parentElement);
        showElement(countdownSeconds.parentElement);
        hideElement(lockoutActions);

        // Present lockout UI overlay
        showElement(lockoutOverlay);

        // Initiate countdown timer
        disableSearchTemporarily(durationSeconds);
    }

    /**
     * Count down timer to unlock system
     * @param {number} durationSeconds 
     */
    function disableSearchTemporarily(durationSeconds) {
        if (window.lockoutInterval) {
            clearInterval(window.lockoutInterval);
        }

        let remaining = durationSeconds;
        countdownSeconds.textContent = remaining;
        progressBarFill.style.width = "100%";

        window.lockoutInterval = setInterval(() => {
            remaining--;
            
            if (remaining <= 0) {
                clearInterval(window.lockoutInterval);
                window.lockoutInterval = null;
                
                // Unlock systems
                hideElement(lockoutOverlay);
                employeeIdInput.disabled = false;
                verifyButton.disabled = false;
                
                // Reset failed attempts log and lockout time to allow recovery
                SecuritySystem.clearAttempts();
                SecuritySystem.clearLockoutTime();
                employeeIdInput.focus();
            } else {
                countdownSeconds.textContent = remaining;
                // Shrink progress bar
                const percentage = (remaining / durationSeconds) * 100;
                progressBarFill.style.width = `${percentage}%`;
            }
        }, 1000);
    }

    // ==========================================================================
    // Local Storage Recent Searches Cache
    // ==========================================================================
    function saveRecentSearch(id) {
        try {
            let recent = [];
            try {
                recent = JSON.parse(localStorage.getItem('sanax_recent_verifications')) || [];
            } catch(e) {
                recent = [];
            }

            // Clean duplicates
            recent = recent.filter(item => item.toUpperCase() !== id.toUpperCase());
            
            // Add to front of array
            recent.unshift(id);

            // Keep only top 5 entries
            if (recent.length > 5) {
                recent = recent.slice(0, 5);
            }

            localStorage.setItem('sanax_recent_verifications', JSON.stringify(recent));
            loadRecentSearches();
        } catch (error) {
            console.warn('LocalStorage is disabled or not accessible. Skip caching recent search:', error);
        }
    }

    function loadRecentSearches() {
        let recent = [];
        try {
            recent = JSON.parse(localStorage.getItem('sanax_recent_verifications')) || [];
        } catch(e) {
            recent = [];
        }

        if (recent.length === 0) {
            hideElement(recentSearchesContainer);
            return;
        }

        recentSearchesList.innerHTML = '';
        recent.forEach(id => {
            const badge = document.createElement('span');
            badge.className = 'recent-badge';
            badge.textContent = `STE••••${id.slice(-4)}`;
            badge.addEventListener('click', () => {
                employeeIdInput.value = id;
                handleVerification();
            });
            recentSearchesList.appendChild(badge);
        });

        showElement(recentSearchesContainer);
    }

    // ==========================================================================
    // Utility Helper Functions
    // ==========================================================================
    function showElement(el) {
        el.classList.remove('hidden');
    }

    function hideElement(el) {
        el.classList.add('hidden');
    }

    function formatDate(dateStr) {
        if (!dateStr) return '';
        const parts = dateStr.split('-');
        if (parts.length !== 3) return dateStr;
        
        const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
        return dateObj.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    }

    function escapeHTML(str) {
        if (!str) return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
});
