const mongoose = require("mongoose");

// ponytail: images live in MongoDB so free hosts with wiped disks keep them.
// Atlas free tier is 512MB; move to object storage if that fills up.
module.exports = mongoose.model("Image", new mongoose.Schema({ data: Buffer, type: String }, { timestamps: true }));
