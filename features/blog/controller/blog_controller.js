const Blog = require("../model/blog_model");
const { v4 } = require("uuid");

const retrieveBlog = async (req, res) => {
  try {
    const blog = await Blog.find();
    res.status(200).json({
      title: "Success",
      data: blog,
    });

    res.status(200).json({
      title: "Successful",
      message: "Successfully Retrieved",
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const updateBlog = async (req, res) => {
  try {
    const { customID, title, content, images } = req.body;
    const blog = await Blog.findOne({ customID: customID });
    const updatedData = {
      title: title != null ? title : blog.title,
      content: content != null ? content : blog.content,
      images: images != null ? images : blog.images,
    };
    if (!blog) {
      res.status(404).json({
        title: "Not Found",
        message: "The blog service you are looking for does not exist",
      });
    } else {
      const blog = await Blog.findOneAndUpdate(
        { customID: blog.customID },
        updatedData
      );
      if (!blog) {
        res.status(400).json({
          title: "Unable To Update Blog",
          message:
            "Sorry, but we are unable to update this blog at the moment, please try again later. Thank You",
        });
      } else {
        res.status(200).json({
          title: "Blog Updated Successfully",
          message: "You have successfully updated this blog service",
        });
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const deleteBlog = async (req, res) => {
  try {
    const { customID } = req.body;
    const blog = await Blog.findOne({ customID });

    if (!blog) {
      res.status(404).json({
        title: "Blog Not Found",
        message: "The blog service you are looking for was not found",
      });
    } else {
      const deleteData = await userBlog.findOneAndDelete({
        customID: blog.customID,
      });
      if (!deleteData) {
        res.status(400).json({
          title: "Unable To Delete this blog Service",
          message:
            "Sorry, but we are unable to delete this blog service at the moment, please try again later. Thank You",
        });
      } else {
        res.status(200).json({
          title: "Service Successfully Deleted",
          message: "You have successfully deleted this blog service",
        });
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const createBlog = async (req, res) => {
  try {
    const { author, images, content, title } = req.body;

    const newRegistration = new Blog({
      customID: v4(),
      author,
      images,
      content,
      title,
    });
    const saveBlog = await newRegistration.save();
    if (!saveBlog) {
      res.status(400).json({
        title: "Unable to Register Blog",
        message:
          "Sorry, we are unable to register this blog, please try again later",
      });
    } else {
      res.status(201).json({
        title: "Successfully Registered Blog",
        message: "You have successfully registered this blog",
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

module.exports = {
  retrieveBlog,
  createBlog,
  updateBlog,
  deleteBlog,
};
