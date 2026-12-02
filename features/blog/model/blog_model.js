const mongoose = require("mongoose");

const blogRegistration = new mongoose.Schema({
    customID:{
        type:String
    },
    images:{
        type:[String]
    },
    author:{
        type:String
    },
    title:{
        type:String
    },
    content:{
        type:String
    },
},{timestamps: true}
);

module.exports=mongoose.model("blogUsers", blogRegistration);