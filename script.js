/**
 * Internship Verification Portal
 * Sanax Tech Pvt. Ltd.
 * 
 * Production-ready modular JavaScript codebase.
 */

// ==========================================================================
// Security & Fraud Detection State
// ==========================================================================
const SecuritySystem = {
    // Generate a unique session token for the current tab/load
    sessionToken: `sess_${Math.random().toString(36).slice(2, 11)}_${Date.now()}`,
    
    // In-memory log of failed verification searches
    // Stores: { id: string, timestamp: Date, browserSession: string }
    failedAttemptsLog: [],

    /**
     * Log a failed verification attempt.
     * @param {string} id The ID that was searched
     */
    logFailedAttempt(id) {
        this.failedAttemptsLog.push({
            id: id,
            timestamp: new Date(),
            browserSession: this.sessionToken
        });
    },

    /**
     * Returns the count of failed attempts for a specific ID in this session.
     * @param {string} id 
     */
    getFailedCountForId(id) {
        return this.failedAttemptsLog.filter(attempt => attempt.id.toLowerCase() === id.toLowerCase()).length;
    },

    /**
     * Returns the number of unique invalid IDs searched in this session.
     */
    getUniqueFailedIdsCount() {
        const uniqueIds = new Set(this.failedAttemptsLog.map(attempt => attempt.id.toLowerCase()));
        return uniqueIds.size;
    },

    /**
     * Returns the total count of failed attempts in this session.
     */
    getTotalFailedCount() {
        return this.failedAttemptsLog.length;
    }
};

// ==========================================================================
// Data Layer - InternshipService (Modular Integration)
// ==========================================================================
const InternshipService = {
    cachedInterns: null,

    /**
     * Loads the database list of interns.
     * Design is modular so this JSON fetch can be replaced with a REST API, Firebase,
     * Supabase, etc. simply by changing this function's internal fetch logic.
     * @returns {Promise<Array>} List of intern objects
     */
    async loadInterns() {
        if (this.cachedInterns) {
            return this.cachedInterns;
        }

        try {
            // Emulating async API response delay for premium loading experience
            await new Promise(resolve => setTimeout(resolve, 800));
            
            const response = await fetch('data/interns.json');
            if (!response.ok) {
                throw new Error(`Failed to load interns database. HTTP status: ${response.status}`);
            }
            this.cachedInterns = await response.json();
            return this.cachedInterns;
        } catch (error) {
            console.error('Error fetching interns database:', error);
            throw error;
        }
    },

    /**
     * Query the interns registry for a matching ID.
     * Performs normalize-search (case-insensitive, trims white space).
     * @param {string} id Unique Internship ID to look up
     * @returns {Promise<Object|null>} Matching intern object or null
     */
    async searchIntern(id) {
        const interns = await this.loadInterns();
        const normalizedId = id.trim().toLowerCase();
        
        const match = interns.find(intern => intern.id.trim().toLowerCase() === normalizedId);
        return match || null;
    }
};

// ==========================================================================
// Application UI Controller
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    // DOM Cache
    const internshipIdInput = document.getElementById('internshipIdInput');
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

    // Event Listeners
    verifyButton.addEventListener('click', handleVerification);
    internshipIdInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleVerification();
        }
    });

    // Real-time keystroke visual validation
    internshipIdInput.addEventListener('input', () => {
        const value = internshipIdInput.value.trim();
        
        // Remove error outline style as user types
        internshipIdInput.classList.remove('shake-input');

        if (value === "") {
            hideElement(formatFeedback);
            return;
        }

        // Live format testing
        if (validateID(value)) {
            formatFeedback.textContent = "✓ Correct ID Format";
            formatFeedback.className = "format-feedback success-message";
            showElement(formatFeedback);
        } else {
            formatFeedback.textContent = "Expected Format: STI + 8 digits (e.g. STI20260001)";
            formatFeedback.className = "format-feedback error-message";
            showElement(formatFeedback);
        }
    });

    /**
     * Primary handler when user clicks verify or presses Enter.
     */
    async function handleVerification() {
        const inputId = internshipIdInput.value;
        const normalizedId = inputId.trim();

        // 1. Check for Empty Search
        if (!normalizedId) {
            internshipIdInput.classList.add('shake-input');
            displayError("Please enter an Internship ID.", true);
            return;
        }

        // 2. Validate the ID Format (Rule 3 treats malformed IDs as failed attempts)
        const isValidFormat = validateID(normalizedId);
        
        if (!isValidFormat) {
            internshipIdInput.classList.add('shake-input');
            
            // Log as failed attempt for security checks (Rule 3)
            SecuritySystem.logFailedAttempt(normalizedId);
            
            displayError(`Invalid Internship ID format.<br><small style="margin-top: 5px; display: inline-block;">Expected format: <strong>STI20260001</strong> (STI followed by 8 digits)</small>`, false);
            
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
            // 3. Query Database / InternshipService
            const intern = await InternshipService.searchIntern(normalizedId);
            hideLoading();

            if (intern) {
                // Success: Display Verified Intern details
                displayVerification(intern);
                // Save ID to recent searches cache (normalize to database casing)
                saveRecentSearch(intern.id);
            } else {
                // Failure: ID is valid format but doesn't exist in registry
                SecuritySystem.logFailedAttempt(normalizedId);
                
                displayError(`INVALID INTERNSHIP ID<br><small style="margin-top: 5px; font-weight: 400; display: inline-block; color: var(--text-muted);">This Internship ID does not exist in the official records of Sanax Tech Pvt. Ltd.</small>`, false);
                
                // Perform Security Assessment
                detectSuspiciousActivity(normalizedId);
            }
        } catch (error) {
            hideLoading();
            displayError("A database connection error occurred. Please try again later.", true);
        }
    }

    /**
     * Regular Expression Match: ID must match STI followed by 8 digits (STI########).
     * @param {string} id 
     * @returns {boolean}
     */
    function validateID(id) {
        const regex = /^STI\d{8}$/i;
        return regex.test(id);
    }

    /**
     * Displays a successful verification details card.
     * @param {Object} intern 
     */
    function displayVerification(intern) {
        // Format dates into readable formats (e.g. June 1, 2026)
        const joinDateFormatted = formatDate(intern.joiningDate);
        const endDateFormatted = formatDate(intern.endDate);
        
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
        const statusLower = intern.status.toLowerCase();
        if (statusLower === 'active') statusClass = 'active';
        else if (statusLower === 'completed') statusClass = 'completed';
        else if (statusLower === 'terminated') statusClass = 'terminated';

        // Render card
        resultsWrapper.innerHTML = `
            <section class="card glass-card result-card verified-card">
                <div class="watermark">STI</div>
                
                <div class="result-status-header verified">
                    <svg class="icon-status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    VERIFIED INTERN
                </div>

                <div class="intern-grid">
                    <div class="grid-item grid-item-full">
                        <span class="grid-label">Intern Name</span>
                        <span class="grid-value intern-name">${escapeHTML(intern.name)}</span>
                    </div>
                    
                    <div class="grid-item">
                        <span class="grid-label">Internship ID</span>
                        <span class="grid-value" style="font-family: monospace; letter-spacing: 0.5px;">${intern.id}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Current Status</span>
                        <span class="status-badge ${statusClass}">${intern.status}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Role</span>
                        <span class="grid-value">${escapeHTML(intern.role)}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Domain</span>
                        <span class="grid-value">${escapeHTML(intern.domain)}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">Joining Date</span>
                        <span class="grid-value">${joinDateFormatted}</span>
                    </div>

                    <div class="grid-item">
                        <span class="grid-label">End Date</span>
                        <span class="grid-value">${endDateFormatted}</span>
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
    }

    /**
     * Displays error card for failed search or invalid validation.
     * @param {string} message 
     * @param {boolean} isEmptySearch Specifies if the error card represents a simple empty input warning
     */
    function displayError(message, isEmptySearch = false) {
        if (isEmptySearch) {
            resultsWrapper.innerHTML = `
                <section class="card glass-card result-card error-card" style="border-top-color: var(--color-warning);">
                    <div class="error-details">
                        <div class="lockout-shield" style="background-color: var(--color-warning-bg); color: var(--color-warning);">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 28px; height: 28px;">
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="12" y1="8" x2="12" y2="12"></line>
                                <line x1="12" y1="16" x2="12.01" y2="16"></line>
                            </svg>
                        </div>
                        <h3 class="error-title" style="color: var(--color-warning);">Search Input Warning</h3>
                        <p class="error-message">${message}</p>
                    </div>
                </section>
            `;
            return;
        }

        resultsWrapper.innerHTML = `
            <section class="card glass-card result-card error-card">
                <div class="result-status-header error">
                    <svg class="icon-status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                    INVALID INTERNSHIP ID
                </div>
                <div class="error-details">
                    <p class="error-message">This Internship ID does not exist in the official records of <strong>Sanax Tech Pvt. Ltd.</strong></p>
                    <p class="error-action-text" style="color: var(--text-muted);">Please double check the format or reach out to the organization for assistance.</p>
                </div>
            </section>
        `;
    }

    /**
     * Dynamic state loader toggling
     */
    function showLoading() {
        showElement(loaderContainer);
        // Disable input while running search
        internshipIdInput.disabled = true;
        verifyButton.disabled = true;
    }

    function hideLoading() {
        hideElement(loaderContainer);
        internshipIdInput.disabled = false;
        verifyButton.disabled = false;
        internshipIdInput.focus();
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
            triggerLockout(true); // Permanent session block (instructs user to refresh after 60s)
            return;
        }

        // RULE 2: If more than 10 unique invalid IDs are searched, trigger 60s Lockout
        if (uniqueFailedCount > 10) {
            triggerLockout(false); // 60s timer block
            return;
        }

        // RULE 1: If the same invalid ID is searched more than 3 times, show warning alert banner
        if (singleIdFailedCount > 3) {
            showElement(suspiciousActivityBanner);
        }
    }

    /**
     * Disable input interfaces and display custom overlay lockout warnings.
     * @param {boolean} isPermanentRule4 
     */
    function triggerLockout(isPermanentRule4) {
        // Disables inputs
        internshipIdInput.value = "";
        internshipIdInput.disabled = true;
        verifyButton.disabled = true;
        hideElement(formatFeedback);
        resultsWrapper.innerHTML = "";
        hideElement(suspiciousActivityBanner);

        // Configure Lockout message
        if (isPermanentRule4) {
            lockoutTitle.textContent = "Security Warning";
            lockoutMessage.innerHTML = "Possible automated verification attempts detected.<br>Verification has been suspended. Please refresh the page after 60 seconds to continue.";
            hideElement(progressBarFill.parentElement);
            hideElement(countdownSeconds.parentElement);
            
            // Wait 60s before revealing the "Refresh" action button
            setTimeout(() => {
                showElement(lockoutActions);
            }, 60000);
        } else {
            lockoutTitle.textContent = "⚠ Suspicious Activity Detected";
            lockoutMessage.innerHTML = "Potential enumeration attack detected.<br>Verification has been temporarily restricted.";
            showElement(progressBarFill.parentElement);
            showElement(countdownSeconds.parentElement);
            hideElement(lockoutActions);
            
            // Initiate 60 second countdown timer
            disableSearchTemporarily(60);
        }

        // Present lockout UI overlay
        showElement(lockoutOverlay);
    }

    /**
     * Count down timer to unlock system for Rule 2.
     * @param {number} durationSeconds 
     */
    function disableSearchTemporarily(durationSeconds) {
        let remaining = durationSeconds;
        countdownSeconds.textContent = remaining;
        progressBarFill.style.width = "100%";

        const interval = setInterval(() => {
            remaining--;
            countdownSeconds.textContent = remaining;
            
            // Shrink progress bar
            const percentage = (remaining / durationSeconds) * 100;
            progressBarFill.style.width = `${percentage}%`;

            if (remaining <= 0) {
                clearInterval(interval);
                
                // Unlock systems
                hideElement(lockoutOverlay);
                internshipIdInput.disabled = false;
                verifyButton.disabled = false;
                
                // Reset failed attempts log to allow recovery
                SecuritySystem.failedAttemptsLog = [];
                internshipIdInput.focus();
            }
        }, 1000);
    }

    // ==========================================================================
    // Local Storage Recent Searches Cache
    // ==========================================================================
    function saveRecentSearch(id) {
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
            badge.textContent = id;
            badge.addEventListener('click', () => {
                internshipIdInput.value = id;
                // Trigger visual validations
                internshipIdInput.dispatchEvent(new Event('input'));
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
