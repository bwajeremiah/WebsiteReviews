from pymongo import MongoClient
import json
import re
import threading
from collections import defaultdict
from .websiteFormat import Website
from flask import Flask, jsonify, request
from flask_sock import Sock

app = Flask(__name__)
sock = Sock(app)

uri = "mongodb+srv://bwajeremiah_db_user:39firehouse@cluster0.hklay79.mongodb.net/"
client = MongoClient(uri)

# Live overlay connections, grouped per v_uuid (one bucket per user's overlay).
# v_uuid acts as a bearer secret: whoever knows it can subscribe to that stream.
clients: dict[str, set] = defaultdict(set)
clients_lock = threading.Lock()
send_lock = threading.Lock()

# Last payload received per v_uuid, replayed to an overlay that connects late.
latest_payload: dict[str, dict] = {}
latest_lock = threading.Lock()


@sock.route("/ws")
def ws(ws):
    # The overlay identifies itself with ?v_uuid=... on connect.
    v_uuid = request.args.get("v_uuid") or request.args.get("v")

    if not v_uuid:
        # No identity: refuse to subscribe to anyone's stream.
        return

    with clients_lock:
        clients[v_uuid].add(ws)

    try:
        # Catch this overlay up if it connected after the last /receive.
        with latest_lock:
            payload = latest_payload.get(v_uuid)
        if payload is not None:
            with send_lock:
                ws.send(json.dumps(payload))

        # Keep the connection open; the server pushes data from /receive.
        while True:
            if ws.receive() is None:
                break
    except Exception:
        pass
    finally:
        with clients_lock:
            clients[v_uuid].discard(ws)
            if not clients[v_uuid]:
                clients.pop(v_uuid, None)


def broadcast(v_uuid: str, payload: dict) -> None:
    """Send a payload only to the overlays registered under this v_uuid."""
    message = json.dumps(payload)

    with clients_lock:
        targets = list(clients.get(v_uuid, ()))

    with send_lock:
        for target in targets:
            try:
                target.send(message)
            except Exception:
                with clients_lock:
                    clients[v_uuid].discard(target)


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


@app.post("/receive")
def receive():
    try:
        data = request.get_json(silent=True)

        if not data or not isinstance(data, dict):
            return jsonify({
                "status": "error",
                "message": "No JSON data received"
            }), 400

        v_uuid = data.get("v_uuid")
        domain = data.get("domain")

        if not isinstance(v_uuid, str) or not v_uuid:
            return jsonify({
                "status": "error",
                "message": "Missing v_uuid"
            }), 400

        if not isinstance(domain, str) or not domain:
            return jsonify({
                "status": "error",
                "message": "Missing domain"
            }), 400
        database = client.get_database("WebsiteReviews")
        websites = database.get_collection("Website")

        average_rating = None
        try:
            # Accept the bare hostname the userscript sends and the full URL
            # stored in the database (e.g. "github.com" vs "https://github.com").
            host = re.sub(r"^[a-z]+://", "", domain.strip().lower()).split("/")[0]
            if host.startswith("www."):
                host = host[4:]

            result = list(websites.aggregate([
                {"$match": {"$expr": {"$regexMatch": {
                    "input": "$url",
                    "regex": rf"^(?:https?://)?(?:www\.)?{re.escape(host)}(?:[/:?#]|$)",
                    "options": "i",
                }}}},
                {"$group": {
                    "_id": None,
                    "averageRating": {"$avg": "$rating"}
                }}
            ]))
            if result:
                average_rating = result[0]["averageRating"]
        except Exception as e:
            # Don't block the overlay if the rating lookup fails.
            print(f"Rating lookup failed for {domain}: {e}")

        payload = {
            "domain": domain,
            "v_uuid": v_uuid,
            "averageRating": average_rating
        }

        with latest_lock:
            latest_payload[v_uuid] = payload

        broadcast(v_uuid, payload)

        print("Received data:", payload)

        return jsonify({
            "status": "success",
            "message": "Data received successfully",
            "received": payload
        }), 200

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


print("Database successfully initialized!")


def main() -> None:
    app.run(debug=True, port=8000)


if __name__ == "__main__":
    main()