const axios =
  require("axios");

async function sendSMS(
  phone,
  message
) {

  if (!phone || !message) {
    throw new Error(
      "Phone number and message are required"
    );
  }

  try {

    const cleanPhone =
      String(phone)
        .trim()
        .replace(/\s+/g, "")
        .replace(/-/g, "");

    let formattedPhone;

    if (
      cleanPhone.startsWith("+")
    ) {

      formattedPhone =
        cleanPhone;

    } else if (
      cleanPhone.startsWith("0")
    ) {

      formattedPhone =
        `+233${cleanPhone.slice(1)}`;

    } else if (
      cleanPhone.startsWith("233")
    ) {

      formattedPhone =
        `+${cleanPhone}`;

    } else {

      formattedPhone =
        `+${cleanPhone}`;

    }


    const response =
      await axios.post(
        "https://sms.arkesel.com/api/v2/sms/send",
        {
          sender:
            "MIEZA",

          message,

          recipients: [
            formattedPhone
          ]
        },
        {
          timeout: 15000,
          maxRedirects: 0,
          headers: {
            "api-key":
              process.env.ARKESEL_API_KEY,

            "Content-Type":
              "application/json"
          }
        }
      );


    return response.data;

  } catch (err) {

    console.error("SMS request failed:", err.name || "Error");

    throw err;

  }

}

module.exports =
  sendSMS;