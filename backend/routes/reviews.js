const express = require("express");
const router = express.Router();

const Review = require("../models/Review");
const Order = require("../models/Order");


// ======================================
// SUBMIT REVIEW
// ======================================

router.post("/", require("../utils/orderAccess").requireOrderAccess(req=>req.body?.orderId), async (req, res) => {

  try {

    const {
      orderId,
      shopRating,
      riderRating,
      shopReview,
      riderReview
    } = req.body;

    if(!Number.isInteger(shopRating)||shopRating<1||shopRating>5||!Number.isInteger(riderRating)||riderRating<1||riderRating>5||[shopReview,riderReview].some(v=>v!==undefined&&(typeof v!=="string"||v.length>2000)))return res.status(400).json({message:"Provide valid ratings and review text."});
    const order =
      await Order.findById(orderId);

    if (!order) {

      return res.status(404).json({
        message: "Order not found"
      });

    }

    if (order.status !== "delivered") {

      return res.status(400).json({
        message:
          "Only delivered orders can be reviewed."
      });

    }

    const existing =
      await Review.findOne({
        orderId
      });

    if (existing) {

      return res.status(400).json({
        message:
          "You have already reviewed this order."
      });

    }

    const review =
      new Review({

        orderId,

        shopId:
          order.shopId,

        riderId:
          order.riderId,

        customerName:
          order.customerName,

        customerPhone:
          order.customerPhone,

        shopRating,

        riderRating,

        shopReview,

        riderReview

      });

    await review.save();

    res.json({

      success: true,

      message:
        "Review submitted successfully."

    });

  }

  catch(err){

    console.error("Request failed:", err.name || "Error");

    res.status(500).json({
      message:
        "Server error"
    });

  }

});


// ======================================
// SHOP REVIEWS
// ======================================

router.get(
"/shop/:shopId",

async(req,res)=>{

try{

const reviews =
await Review.find({

shopId:
req.params.shopId

}).select("customerName shopRating shopReview riderRating riderReview createdAt")
.sort({
createdAt:-1
});

res.json(reviews.map(r=>({customerName:String(r.customerName||"Customer").trim().split(/\s+/)[0],shopRating:r.shopRating,shopReview:r.shopReview,riderRating:r.riderRating,riderReview:r.riderReview,createdAt:r.createdAt})));

}

catch(err){

res.status(500).json({
message:"Server error"
});

}

});


// ======================================
// RIDER REVIEWS
// ======================================

router.get(
"/rider/:riderId",

async(req,res)=>{

try{

const reviews =
await Review.find({

riderId:
req.params.riderId

}).select("customerName shopRating shopReview riderRating riderReview createdAt")
.sort({
createdAt:-1
});

res.json(reviews.map(r=>({customerName:String(r.customerName||"Customer").trim().split(/\s+/)[0],shopRating:r.shopRating,shopReview:r.shopReview,riderRating:r.riderRating,riderReview:r.riderReview,createdAt:r.createdAt})));

}

catch(err){

res.status(500).json({
message:"Server error"
});

}

});


// ======================================
// SHOP RATING SUMMARY
// ======================================

router.get(
"/shop-rating/:shopId",

async(req,res)=>{

try{

const reviews =
await Review.find({

shopId:
req.params.shopId

});

const total =
reviews.length;

const average =
total
? (
reviews.reduce(

(sum,r)=>
sum+r.shopRating,

0

)/total

).toFixed(1)
:0;

res.json({

average,

total

});

}

catch(err){

res.status(500).json({
message:"Server error"
});

}

});


// ======================================
// RIDER RATING SUMMARY
// ======================================

router.get(
"/rider-rating/:riderId",

async(req,res)=>{

try{

const reviews =
await Review.find({

riderId:
req.params.riderId

});

const ratings =
reviews.filter(
r=>r.riderRating
);

const total =
ratings.length;

const average =
total
?(
ratings.reduce(

(sum,r)=>
sum+r.riderRating,

0

)/total

).toFixed(1)
:0;

res.json({

average,

total

});

}

catch(err){

res.status(500).json({
message:"Server error"
});

}

});

module.exports = router;