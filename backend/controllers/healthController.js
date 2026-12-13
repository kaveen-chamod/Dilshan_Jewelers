const getHealth = (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Dilshan Jewelers API is running.",
    timestamp: new Date().toISOString(),
  });
};

module.exports = { getHealth };
