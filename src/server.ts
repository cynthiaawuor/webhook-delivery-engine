import express from "express";
import dotenv from "dotenv";
import { deliveryService } from "./services/deliveryWorker.js";

dotenv.config();

const app = express();
app.use(express.json());

app.post("/events", (req, res) => {
  deliveryService(req.body);

  res.status(200).send({
    message: "Event received and will be processed",
  });
});

// app.get("/events/:id", (req, res) => {
//   const event = getWebhookEvent(req.params.id);

//   if (!event) {
//     res.status(404).send({ error: "Event not found" });
//     return;
//   }

//   res.status(200).send(event);
// });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on localhost:${PORT}`));
