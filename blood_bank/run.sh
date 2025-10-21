#!/bin/bash

# Blood Bank Management System - Start Script

echo "🩸 Starting Blood Bank Management System..."
echo ""

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
source venv/bin/activate

# Install dependencies
echo "Installing dependencies..."
pip install -r requirements.txt > /dev/null 2>&1

echo ""
echo "✅ Setup complete!"
echo ""
echo "🌐 Starting server at http://localhost:5000"
echo "📊 Access the dashboard at http://localhost:5000"
echo ""
echo "Press CTRL+C to stop the server"
echo ""

# Run the application
python3 app.py
