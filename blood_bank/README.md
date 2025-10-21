# Blood Bank Management System

A comprehensive web-based Blood Bank Management System built with Flask (Python) backend and modern HTML/CSS/JavaScript frontend.

## Features

### 🎯 Core Functionality
- **Dashboard**: Real-time statistics and blood inventory overview
- **Donor Management**: Register, view, and manage blood donors
- **Blood Inventory**: Track blood stock with expiry dates
- **Request Management**: Handle blood requests from hospitals
- **Hospital Management**: Maintain hospital database

### 📊 Key Features
- Blood type tracking (A+, A-, B+, B-, AB+, AB-, O+, O-)
- Automatic blood expiry calculation (35 days from collection)
- Urgency levels for requests (Emergency, Urgent, Normal)
- Request status tracking (Pending, Approved, Fulfilled, Rejected)
- Real-time inventory updates
- Search and filter capabilities

## Technology Stack

### Backend
- **Flask**: Web framework
- **SQLAlchemy**: ORM for database operations
- **SQLite**: Database (easy to setup, no configuration needed)
- **Flask-CORS**: Cross-origin resource sharing

### Frontend
- **HTML5/CSS3**: Modern UI structure and styling
- **JavaScript**: Dynamic frontend interactions
- **Responsive Design**: Works on desktop and mobile devices

## Installation & Setup

### Prerequisites
- Python 3.7 or higher
- pip (Python package manager)

### Step 1: Install Dependencies
```bash
cd blood_bank
pip install -r requirements.txt
```

### Step 2: Run the Application
```bash
python3 app.py
```

The server will start at `http://localhost:5000`

### Step 3: Access the System
Open your web browser and navigate to:
```
http://localhost:5000
```

## Default Login
- **Username**: admin
- **Password**: admin123

## Project Structure
```
blood_bank/
│
├── app.py                  # Flask backend application
├── requirements.txt        # Python dependencies
├── blood_bank.db          # SQLite database (auto-generated)
│
└── static/
    ├── index.html         # Main HTML file
    ├── style.css          # CSS styling
    └── app.js             # JavaScript functionality
```

## Database Schema

### Tables
1. **User**: System users (admin, staff)
2. **Donor**: Blood donor information
3. **BloodInventory**: Blood stock tracking
4. **Hospital**: Registered hospitals
5. **BloodRequest**: Blood requests from hospitals

## API Endpoints

### Statistics
- `GET /api/stats` - Dashboard statistics

### Donors
- `GET /api/donors` - Get all donors
- `POST /api/donors` - Add new donor
- `PUT /api/donors/<id>` - Update donor
- `DELETE /api/donors/<id>` - Delete donor

### Inventory
- `GET /api/inventory` - Get all inventory
- `POST /api/inventory` - Add blood stock
- `DELETE /api/inventory/<id>` - Delete inventory item

### Hospitals
- `GET /api/hospitals` - Get all hospitals
- `POST /api/hospitals` - Add new hospital
- `DELETE /api/hospitals/<id>` - Delete hospital

### Requests
- `GET /api/requests` - Get all requests
- `POST /api/requests` - Create new request
- `PUT /api/requests/<id>/status` - Update request status
- `DELETE /api/requests/<id>` - Delete request

## Usage Guide

### Adding a Donor
1. Navigate to "Donors" page
2. Click "+ Add Donor" button
3. Fill in donor information (name, email, phone, blood type, age, gender)
4. Click "Add Donor"

### Adding Blood Stock
1. Navigate to "Inventory" page
2. Click "+ Add Stock" button
3. Enter blood type, quantity, collection date, and donor ID (optional)
4. System automatically calculates expiry date (35 days from collection)
5. Click "Add Stock"

### Creating a Blood Request
1. Navigate to "Requests" page
2. Click "+ New Request" button
3. Select hospital, enter patient name, blood type, quantity, and urgency
4. Click "Submit Request"

### Managing Requests
- **Approve**: Mark request as approved
- **Fulfill**: Complete the request and deduct from inventory
- **Reject**: Reject the request

## Features Explained

### Blood Inventory Tracking
- Each unit = 450ml of blood
- Blood expires 35 days after collection
- Automatic status updates (available, reserved, used, expired)
- Real-time quantity tracking

### Request Priority System
- **Emergency**: Critical cases requiring immediate attention
- **Urgent**: High priority cases
- **Normal**: Standard requests

### Automatic Inventory Deduction
When a request is marked as "Fulfilled", the system automatically:
1. Deducts the requested quantity from available inventory
2. Uses blood with nearest expiry date first (FIFO)
3. Updates inventory status

## Customization

### Changing Blood Expiry Period
Edit `app.py`, line with `timedelta(days=35)` to change expiry duration

### Modifying Blood Types
Edit the blood type arrays in both `app.py` and `static/index.html`

### Styling
Modify `static/style.css` to customize colors, fonts, and layout

## Troubleshooting

### Port Already in Use
If port 5000 is busy, change the port in `app.py`:
```python
app.run(debug=True, host='0.0.0.0', port=8080)  # Change 5000 to 8080
```

### Database Issues
Delete `blood_bank.db` file and restart the application to reset database

### CORS Issues
If frontend and backend are on different ports, Flask-CORS is already configured

## Security Notes
⚠️ **Important for Production**:
- Change the SECRET_KEY in app.py
- Use a production-grade database (PostgreSQL, MySQL)
- Implement proper authentication and authorization
- Use HTTPS
- Add input validation and sanitization
- Implement rate limiting

## Future Enhancements
- [ ] User authentication and role-based access
- [ ] Email notifications for low stock alerts
- [ ] SMS alerts for urgent requests
- [ ] Donor eligibility checking (last donation date)
- [ ] Report generation and printing
- [ ] Blood donation camp management
- [ ] Mobile app integration
- [ ] QR code for donor cards

## Contributing
Feel free to fork this project and submit pull requests for any improvements.

## License
This project is open source and available for educational purposes.

## Support
For issues or questions, please create an issue in the repository.

---

**Built with ❤️ for better healthcare management**
