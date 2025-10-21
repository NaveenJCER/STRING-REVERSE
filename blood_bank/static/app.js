// API Base URL
const API_URL = 'http://localhost:5000/api';

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    setupNavigation();
    loadDashboard();
});

// Navigation
function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            
            // Update active state
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            
            // Show corresponding page
            const pageName = link.dataset.page;
            showPage(pageName);
        });
    });
}

function showPage(pageName) {
    const pages = document.querySelectorAll('.page');
    pages.forEach(page => page.classList.remove('active'));
    
    const targetPage = document.getElementById(`${pageName}-page`);
    if (targetPage) {
        targetPage.classList.add('active');
        
        // Load data for the page
        switch(pageName) {
            case 'dashboard':
                loadDashboard();
                break;
            case 'donors':
                loadDonors();
                break;
            case 'inventory':
                loadInventory();
                break;
            case 'requests':
                loadRequests();
                loadHospitalsForSelect();
                break;
            case 'hospitals':
                loadHospitals();
                break;
        }
    }
}

// Dashboard
async function loadDashboard() {
    try {
        const response = await fetch(`${API_URL}/stats`);
        const stats = await response.json();
        
        document.getElementById('total-donors').textContent = stats.total_donors;
        document.getElementById('total-hospitals').textContent = stats.total_hospitals;
        document.getElementById('total-requests').textContent = stats.total_requests;
        document.getElementById('pending-requests').textContent = stats.pending_requests;
        
        // Display blood inventory
        const inventoryContainer = document.getElementById('blood-inventory');
        inventoryContainer.innerHTML = '';
        
        const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
        bloodTypes.forEach(type => {
            const quantity = stats.inventory[type] || 0;
            const card = document.createElement('div');
            card.className = 'blood-card';
            card.innerHTML = `
                <h3>${type}</h3>
                <p>Blood Type</p>
                <div class="quantity">${quantity}</div>
                <p>Units Available</p>
            `;
            inventoryContainer.appendChild(card);
        });
    } catch (error) {
        console.error('Error loading dashboard:', error);
    }
}

// Donors
async function loadDonors() {
    try {
        const response = await fetch(`${API_URL}/donors`);
        const donors = await response.json();
        
        const tbody = document.getElementById('donors-table');
        tbody.innerHTML = '';
        
        donors.forEach(donor => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${donor.id}</td>
                <td>${donor.name}</td>
                <td>${donor.email}</td>
                <td>${donor.phone}</td>
                <td><strong>${donor.blood_type}</strong></td>
                <td>${donor.age}</td>
                <td>${donor.gender}</td>
                <td>${donor.last_donation || 'Never'}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn btn-danger" onclick="deleteDonor(${donor.id})">Delete</button>
                    </div>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading donors:', error);
    }
}

function filterDonors() {
    const searchTerm = document.getElementById('donor-search').value.toLowerCase();
    const rows = document.querySelectorAll('#donors-table tr');
    
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        row.style.display = text.includes(searchTerm) ? '' : 'none';
    });
}

async function addDonor(event) {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    try {
        const response = await fetch(`${API_URL}/donors`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            closeModal('add-donor-modal');
            form.reset();
            loadDonors();
            showNotification('Donor added successfully!');
        }
    } catch (error) {
        console.error('Error adding donor:', error);
        alert('Failed to add donor');
    }
}

async function deleteDonor(id) {
    if (!confirm('Are you sure you want to delete this donor?')) return;
    
    try {
        const response = await fetch(`${API_URL}/donors/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadDonors();
            showNotification('Donor deleted successfully!');
        }
    } catch (error) {
        console.error('Error deleting donor:', error);
        alert('Failed to delete donor');
    }
}

// Inventory
async function loadInventory() {
    try {
        const response = await fetch(`${API_URL}/inventory`);
        const inventory = await response.json();
        
        const tbody = document.getElementById('inventory-table');
        tbody.innerHTML = '';
        
        inventory.forEach(item => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${item.id}</td>
                <td><strong>${item.blood_type}</strong></td>
                <td>${item.quantity}</td>
                <td>${item.collection_date}</td>
                <td>${item.expiry_date}</td>
                <td>${item.donor_id || 'N/A'}</td>
                <td><span class="badge badge-${item.status}">${item.status}</span></td>
                <td>
                    <div class="action-buttons">
                        <button class="btn btn-danger" onclick="deleteInventory(${item.id})">Delete</button>
                    </div>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading inventory:', error);
    }
}

async function addInventory(event) {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    // Remove donor_id if empty
    if (!data.donor_id) {
        delete data.donor_id;
    } else {
        data.donor_id = parseInt(data.donor_id);
    }
    
    try {
        const response = await fetch(`${API_URL}/inventory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            closeModal('add-inventory-modal');
            form.reset();
            loadInventory();
            loadDashboard(); // Refresh dashboard stats
            showNotification('Blood stock added successfully!');
        }
    } catch (error) {
        console.error('Error adding inventory:', error);
        alert('Failed to add inventory');
    }
}

async function deleteInventory(id) {
    if (!confirm('Are you sure you want to delete this inventory item?')) return;
    
    try {
        const response = await fetch(`${API_URL}/inventory/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadInventory();
            loadDashboard();
            showNotification('Inventory item deleted successfully!');
        }
    } catch (error) {
        console.error('Error deleting inventory:', error);
        alert('Failed to delete inventory');
    }
}

// Hospitals
async function loadHospitals() {
    try {
        const response = await fetch(`${API_URL}/hospitals`);
        const hospitals = await response.json();
        
        const tbody = document.getElementById('hospitals-table');
        tbody.innerHTML = '';
        
        hospitals.forEach(hospital => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${hospital.id}</td>
                <td>${hospital.name}</td>
                <td>${hospital.address}</td>
                <td>${hospital.phone}</td>
                <td>${hospital.email || 'N/A'}</td>
                <td>${hospital.contact_person || 'N/A'}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn btn-danger" onclick="deleteHospital(${hospital.id})">Delete</button>
                    </div>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading hospitals:', error);
    }
}

async function loadHospitalsForSelect() {
    try {
        const response = await fetch(`${API_URL}/hospitals`);
        const hospitals = await response.json();
        
        const select = document.getElementById('request-hospital-select');
        select.innerHTML = '<option value="">Select Hospital</option>';
        
        hospitals.forEach(hospital => {
            const option = document.createElement('option');
            option.value = hospital.id;
            option.textContent = hospital.name;
            select.appendChild(option);
        });
    } catch (error) {
        console.error('Error loading hospitals:', error);
    }
}

async function addHospital(event) {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    try {
        const response = await fetch(`${API_URL}/hospitals`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            closeModal('add-hospital-modal');
            form.reset();
            loadHospitals();
            showNotification('Hospital added successfully!');
        }
    } catch (error) {
        console.error('Error adding hospital:', error);
        alert('Failed to add hospital');
    }
}

async function deleteHospital(id) {
    if (!confirm('Are you sure you want to delete this hospital?')) return;
    
    try {
        const response = await fetch(`${API_URL}/hospitals/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadHospitals();
            showNotification('Hospital deleted successfully!');
        }
    } catch (error) {
        console.error('Error deleting hospital:', error);
        alert('Failed to delete hospital');
    }
}

// Blood Requests
async function loadRequests() {
    try {
        const response = await fetch(`${API_URL}/requests`);
        const requests = await response.json();
        
        const tbody = document.getElementById('requests-table');
        tbody.innerHTML = '';
        
        requests.forEach(req => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${req.id}</td>
                <td>${req.hospital_name}</td>
                <td>${req.patient_name}</td>
                <td><strong>${req.blood_type}</strong></td>
                <td>${req.quantity}</td>
                <td><span class="badge badge-${req.urgency}">${req.urgency}</span></td>
                <td><span class="badge badge-${req.status}">${req.status}</span></td>
                <td>${req.request_date}</td>
                <td>
                    <div class="action-buttons">
                        ${req.status === 'pending' ? `
                            <button class="btn btn-success" onclick="updateRequestStatus(${req.id}, 'approved')">Approve</button>
                            <button class="btn btn-warning" onclick="updateRequestStatus(${req.id}, 'fulfilled')">Fulfill</button>
                            <button class="btn btn-danger" onclick="updateRequestStatus(${req.id}, 'rejected')">Reject</button>
                        ` : ''}
                        <button class="btn btn-danger" onclick="deleteRequest(${req.id})">Delete</button>
                    </div>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading requests:', error);
    }
}

async function addRequest(event) {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    // Convert to proper types
    data.hospital_id = parseInt(data.hospital_id);
    data.quantity = parseInt(data.quantity);
    
    try {
        const response = await fetch(`${API_URL}/requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            closeModal('add-request-modal');
            form.reset();
            loadRequests();
            showNotification('Blood request submitted successfully!');
        }
    } catch (error) {
        console.error('Error adding request:', error);
        alert('Failed to submit request');
    }
}

async function updateRequestStatus(id, status) {
    try {
        const response = await fetch(`${API_URL}/requests/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });
        
        if (response.ok) {
            loadRequests();
            loadDashboard(); // Refresh dashboard
            showNotification(`Request ${status} successfully!`);
        }
    } catch (error) {
        console.error('Error updating request:', error);
        alert('Failed to update request status');
    }
}

async function deleteRequest(id) {
    if (!confirm('Are you sure you want to delete this request?')) return;
    
    try {
        const response = await fetch(`${API_URL}/requests/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            loadRequests();
            showNotification('Request deleted successfully!');
        }
    } catch (error) {
        console.error('Error deleting request:', error);
        alert('Failed to delete request');
    }
}

// Modal functions
function showAddDonorModal() {
    document.getElementById('add-donor-modal').classList.add('active');
}

function showAddInventoryModal() {
    document.getElementById('add-inventory-modal').classList.add('active');
    // Set today's date as default
    const today = new Date().toISOString().split('T')[0];
    document.querySelector('#add-inventory-form input[name="collection_date"]').value = today;
}

function showAddHospitalModal() {
    document.getElementById('add-hospital-modal').classList.add('active');
}

function showAddRequestModal() {
    document.getElementById('add-request-modal').classList.add('active');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
}

// Close modal when clicking outside
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
}

// Notification
function showNotification(message) {
    // Simple alert for now - can be enhanced with a toast notification
    alert(message);
}
