from flask import Flask, request, jsonify, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from datetime import datetime, timedelta
from werkzeug.security import generate_password_hash, check_password_hash
import os

app = Flask(__name__, static_folder='static')
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///blood_bank.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SECRET_KEY'] = 'your-secret-key-here'

db = SQLAlchemy(app)
CORS(app)

# Database Models
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password = db.Column(db.String(200), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # admin, staff
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Donor(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(100), unique=True, nullable=False)
    phone = db.Column(db.String(20), nullable=False)
    blood_type = db.Column(db.String(5), nullable=False)  # A+, A-, B+, B-, AB+, AB-, O+, O-
    age = db.Column(db.Integer, nullable=False)
    gender = db.Column(db.String(10), nullable=False)
    address = db.Column(db.String(200))
    last_donation = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'phone': self.phone,
            'blood_type': self.blood_type,
            'age': self.age,
            'gender': self.gender,
            'address': self.address,
            'last_donation': self.last_donation.strftime('%Y-%m-%d') if self.last_donation else None,
            'created_at': self.created_at.strftime('%Y-%m-%d')
        }

class BloodInventory(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    blood_type = db.Column(db.String(5), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)  # in units (1 unit = 450ml)
    collection_date = db.Column(db.DateTime, nullable=False)
    expiry_date = db.Column(db.DateTime, nullable=False)
    donor_id = db.Column(db.Integer, db.ForeignKey('donor.id'))
    status = db.Column(db.String(20), default='available')  # available, reserved, used, expired
    
    def to_dict(self):
        return {
            'id': self.id,
            'blood_type': self.blood_type,
            'quantity': self.quantity,
            'collection_date': self.collection_date.strftime('%Y-%m-%d'),
            'expiry_date': self.expiry_date.strftime('%Y-%m-%d'),
            'donor_id': self.donor_id,
            'status': self.status
        }

class Hospital(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    address = db.Column(db.String(300), nullable=False)
    phone = db.Column(db.String(20), nullable=False)
    email = db.Column(db.String(100))
    contact_person = db.Column(db.String(100))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'address': self.address,
            'phone': self.phone,
            'email': self.email,
            'contact_person': self.contact_person,
            'created_at': self.created_at.strftime('%Y-%m-%d')
        }

class BloodRequest(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    hospital_id = db.Column(db.Integer, db.ForeignKey('hospital.id'), nullable=False)
    blood_type = db.Column(db.String(5), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    urgency = db.Column(db.String(20), nullable=False)  # emergency, urgent, normal
    patient_name = db.Column(db.String(100), nullable=False)
    status = db.Column(db.String(20), default='pending')  # pending, approved, fulfilled, rejected
    request_date = db.Column(db.DateTime, default=datetime.utcnow)
    fulfilled_date = db.Column(db.DateTime)
    notes = db.Column(db.Text)
    
    def to_dict(self):
        hospital = Hospital.query.get(self.hospital_id)
        return {
            'id': self.id,
            'hospital_id': self.hospital_id,
            'hospital_name': hospital.name if hospital else 'Unknown',
            'blood_type': self.blood_type,
            'quantity': self.quantity,
            'urgency': self.urgency,
            'patient_name': self.patient_name,
            'status': self.status,
            'request_date': self.request_date.strftime('%Y-%m-%d %H:%M'),
            'fulfilled_date': self.fulfilled_date.strftime('%Y-%m-%d %H:%M') if self.fulfilled_date else None,
            'notes': self.notes
        }

# Initialize database
with app.app_context():
    db.create_all()
    # Create default admin user if not exists
    if not User.query.filter_by(username='admin').first():
        admin = User(
            username='admin',
            password=generate_password_hash('admin123'),
            role='admin'
        )
        db.session.add(admin)
        db.session.commit()

# Routes
@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('static', path)

# Dashboard statistics
@app.route('/api/stats', methods=['GET'])
def get_stats():
    total_donors = Donor.query.count()
    total_hospitals = Hospital.query.count()
    total_requests = BloodRequest.query.count()
    pending_requests = BloodRequest.query.filter_by(status='pending').count()
    
    # Blood inventory by type
    blood_types = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
    inventory = {}
    for blood_type in blood_types:
        total = db.session.query(db.func.sum(BloodInventory.quantity)).filter(
            BloodInventory.blood_type == blood_type,
            BloodInventory.status == 'available',
            BloodInventory.expiry_date > datetime.utcnow()
        ).scalar() or 0
        inventory[blood_type] = total
    
    return jsonify({
        'total_donors': total_donors,
        'total_hospitals': total_hospitals,
        'total_requests': total_requests,
        'pending_requests': pending_requests,
        'inventory': inventory
    })

# Donor routes
@app.route('/api/donors', methods=['GET'])
def get_donors():
    donors = Donor.query.all()
    return jsonify([donor.to_dict() for donor in donors])

@app.route('/api/donors', methods=['POST'])
def add_donor():
    data = request.json
    donor = Donor(
        name=data['name'],
        email=data['email'],
        phone=data['phone'],
        blood_type=data['blood_type'],
        age=data['age'],
        gender=data['gender'],
        address=data.get('address', '')
    )
    db.session.add(donor)
    db.session.commit()
    return jsonify(donor.to_dict()), 201

@app.route('/api/donors/<int:id>', methods=['PUT'])
def update_donor(id):
    donor = Donor.query.get_or_404(id)
    data = request.json
    donor.name = data.get('name', donor.name)
    donor.email = data.get('email', donor.email)
    donor.phone = data.get('phone', donor.phone)
    donor.blood_type = data.get('blood_type', donor.blood_type)
    donor.age = data.get('age', donor.age)
    donor.gender = data.get('gender', donor.gender)
    donor.address = data.get('address', donor.address)
    db.session.commit()
    return jsonify(donor.to_dict())

@app.route('/api/donors/<int:id>', methods=['DELETE'])
def delete_donor(id):
    donor = Donor.query.get_or_404(id)
    db.session.delete(donor)
    db.session.commit()
    return '', 204

# Blood Inventory routes
@app.route('/api/inventory', methods=['GET'])
def get_inventory():
    inventory = BloodInventory.query.all()
    return jsonify([item.to_dict() for item in inventory])

@app.route('/api/inventory', methods=['POST'])
def add_inventory():
    data = request.json
    collection_date = datetime.strptime(data['collection_date'], '%Y-%m-%d')
    expiry_date = collection_date + timedelta(days=35)  # Blood expires in 35 days
    
    inventory = BloodInventory(
        blood_type=data['blood_type'],
        quantity=data['quantity'],
        collection_date=collection_date,
        expiry_date=expiry_date,
        donor_id=data.get('donor_id'),
        status='available'
    )
    
    # Update donor's last donation date
    if data.get('donor_id'):
        donor = Donor.query.get(data['donor_id'])
        if donor:
            donor.last_donation = collection_date
    
    db.session.add(inventory)
    db.session.commit()
    return jsonify(inventory.to_dict()), 201

@app.route('/api/inventory/<int:id>', methods=['DELETE'])
def delete_inventory(id):
    inventory = BloodInventory.query.get_or_404(id)
    db.session.delete(inventory)
    db.session.commit()
    return '', 204

# Hospital routes
@app.route('/api/hospitals', methods=['GET'])
def get_hospitals():
    hospitals = Hospital.query.all()
    return jsonify([hospital.to_dict() for hospital in hospitals])

@app.route('/api/hospitals', methods=['POST'])
def add_hospital():
    data = request.json
    hospital = Hospital(
        name=data['name'],
        address=data['address'],
        phone=data['phone'],
        email=data.get('email', ''),
        contact_person=data.get('contact_person', '')
    )
    db.session.add(hospital)
    db.session.commit()
    return jsonify(hospital.to_dict()), 201

@app.route('/api/hospitals/<int:id>', methods=['DELETE'])
def delete_hospital(id):
    hospital = Hospital.query.get_or_404(id)
    db.session.delete(hospital)
    db.session.commit()
    return '', 204

# Blood Request routes
@app.route('/api/requests', methods=['GET'])
def get_requests():
    requests = BloodRequest.query.order_by(BloodRequest.request_date.desc()).all()
    return jsonify([req.to_dict() for req in requests])

@app.route('/api/requests', methods=['POST'])
def add_request():
    data = request.json
    blood_request = BloodRequest(
        hospital_id=data['hospital_id'],
        blood_type=data['blood_type'],
        quantity=data['quantity'],
        urgency=data['urgency'],
        patient_name=data['patient_name'],
        notes=data.get('notes', '')
    )
    db.session.add(blood_request)
    db.session.commit()
    return jsonify(blood_request.to_dict()), 201

@app.route('/api/requests/<int:id>/status', methods=['PUT'])
def update_request_status(id):
    blood_request = BloodRequest.query.get_or_404(id)
    data = request.json
    blood_request.status = data['status']
    
    if data['status'] == 'fulfilled':
        blood_request.fulfilled_date = datetime.utcnow()
        # Deduct from inventory
        available_blood = BloodInventory.query.filter(
            BloodInventory.blood_type == blood_request.blood_type,
            BloodInventory.status == 'available',
            BloodInventory.expiry_date > datetime.utcnow()
        ).order_by(BloodInventory.expiry_date).all()
        
        remaining = blood_request.quantity
        for blood in available_blood:
            if remaining <= 0:
                break
            if blood.quantity >= remaining:
                blood.quantity -= remaining
                if blood.quantity == 0:
                    blood.status = 'used'
                remaining = 0
            else:
                remaining -= blood.quantity
                blood.quantity = 0
                blood.status = 'used'
    
    db.session.commit()
    return jsonify(blood_request.to_dict())

@app.route('/api/requests/<int:id>', methods=['DELETE'])
def delete_request(id):
    blood_request = BloodRequest.query.get_or_404(id)
    db.session.delete(blood_request)
    db.session.commit()
    return '', 204

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
