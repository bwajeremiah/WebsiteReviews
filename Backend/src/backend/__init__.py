from pymongo import MongoClient
import json
import time
from .websiteFormat import Website
from flask_socketio import SocketIO, emit
from flask import Flask, jsonify,request
app = Flask(__name__)
uri = "mongodb+srv://bwajeremiah_db_user:39firehouse@cluster0.hklay79.mongodb.net/"
client = MongoClient(uri)
socketio = SocketIO(app, cors_allowed_origins="*")
@socketio.on('from_tampermonkey')
def handle_tm(data):
    emit('to_vue', data, room='vue_clients')

@socketio.on('from_vue')
def handle_vue(data):
    emit('to_tampermonkey', data, room='tm_clients')

try:
    database = client.get_database("WebsiteReviews")
    websites = database.get_collection("Website")
except Exception as e:
    raise Exception("Unable to find the document due to the following error: ", e)
@app.get("/api/website/")
def list_notes():
    all_websites = websites.find()
    return jsonify([Website(website["url"], website["rating"], website["easyNav"], website["adFlood"], website["actuallyFree"]).to_dict() for website in all_websites])
@app.get("/api/website/count")
def get_website_count():
    count = websites.count_documents({})
    return jsonify({"count": count})
@app.post("/api/website")
def add_website():
    data = request.get_json()
    new_website = {
        "url": data.get("url"),
        "rating": data.get("rating"),
        "easyNav": data.get("easyNav"),
        "adFlood": data.get("adFlood"),
        "actuallyFree": data.get("actuallyFree"),
    }
    websites.insert_one(new_website)
    new_website.pop("id", None)  # Remove the _id field before returning the response
    return jsonify(new_website)

if websites.count_documents({}) == 0:
    websites.insert_one({
        "url": "https://google.com",
        "rating": 5,
        "easyNav": True,
        "adFlood": False,
        "actuallyFree": False
    })


print("Database successfully initialized!")
def main() -> None:
    app.run(debug=True, port=8000)

if __name__ == "__main__":
    main()   
    socketio.run(app)