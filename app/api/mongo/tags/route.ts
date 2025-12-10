import { NextResponse } from "next/server";
import dbConnect from "../db";
import mongoose from "mongoose";

const TagSchema = new mongoose.Schema({
  tag: { type: String, required: true, unique: true, index: true },
  usageCount: { type: Number, default: 1 },
  source: { type: String, enum: ["user", "ai", "both"], default: "user" },
  createdAt: { type: Date, default: Date.now },
  lastUsed: { type: Date, default: Date.now },
});

const Tag = mongoose.models.Tag || mongoose.model("Tag", TagSchema);

export async function GET(req: Request) {
  await dbConnect();

  const url = new URL(req.url);
  const query = url.searchParams.get("q");
  const limit = parseInt(url.searchParams.get("limit") || "10");

  try {
    if (query) {
      const regex = new RegExp(query, "i");
      const tags = await Tag.find({
        tag: regex,
      })
        .sort({ usageCount: -1, lastUsed: -1 })
        .limit(limit)
        .lean();

      return NextResponse.json({
        success: true,
        tags: tags.map((t) => t.tag),
      });
    } else {
      const tags = await Tag.find({})
        .sort({ usageCount: -1 })
        .limit(1000)
        .lean();

      return NextResponse.json({
        success: true,
        tags: tags.map((t) => t.tag),
        count: tags.length,
      });
    }
  } catch (error) {
    console.error("Error fetching tags:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch tags" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  await dbConnect();

  try {
    const { tags, source = "user" } = await req.json();

    if (!tags || !Array.isArray(tags)) {
      return NextResponse.json(
        { success: false, error: "Tags array is required" },
        { status: 400 }
      );
    }

    const results = [];

    for (const tagName of tags) {
      const existingTag = await Tag.findOne({ tag: tagName });

      if (existingTag) {
        existingTag.usageCount += 1;
        existingTag.lastUsed = new Date();

        if (existingTag.source !== "both" && existingTag.source !== source) {
          existingTag.source = "both";
        }

        await existingTag.save();
        results.push({ tag: tagName, status: "updated" });
      } else {
        const newTag = new Tag({
          tag: tagName,
          source,
          usageCount: 1,
          lastUsed: new Date(),
        });

        await newTag.save();
        results.push({ tag: tagName, status: "created" });
      }
    }

    return NextResponse.json({
      success: true,
      results,
    });
  } catch (error) {
    console.error("Error saving tags:", error);
    return NextResponse.json(
      { success: false, error: "Failed to save tags" },
      { status: 500 }
    );
  }
}
