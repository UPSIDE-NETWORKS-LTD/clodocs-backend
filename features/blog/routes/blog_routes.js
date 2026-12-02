const blogController = require("../controller/blog_controller");
const route = require("express").Router();

route.get("create-blog", blogController.retrieveBlog);
route.post("create-blog", blogController.createBlog)

route.delete("delete-blog", blogController.deleteBlog);

route.put("update-blog", blogController.updateBlog);

module.exports=route;