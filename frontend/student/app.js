async function connectWallet() {

    const accounts =
        await window.ethereum.request({
            method: "eth_requestAccounts"
        });

    localStorage.setItem(
        "wallet",
        accounts[0]
    );
}

async function sendQuestion() {

    const question =
        document.getElementById("question").value;

    const response =
        await fetch(
            "http://localhost:3000/api/chat",
            {
                method: "POST",
                headers: {
                    "Content-Type":
                    "application/json"
                },
                body: JSON.stringify({
                    question
                })
            }
        );

    const data = await response.json();

    document.getElementById("response")
        .innerText = data.answer;
}