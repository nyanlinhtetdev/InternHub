const getHealth = (req, res) => {
  res.json({
    status: "success",
    message: "InterHub API is running!",
  });
};

module.exports = { getHealth };