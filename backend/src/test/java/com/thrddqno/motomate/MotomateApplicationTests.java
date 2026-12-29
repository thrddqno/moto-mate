package com.thrddqno.motomate;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:postgresql://localhost:5432/motomate_dev",
		"spring.datasource.username=motomate_admin",
		"spring.datasource.password=motomate_password",
		"spring.flyway.enabled=false",
		"security.device-token.encryption-key-base64=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
		"security.device-token.hash-key-base64=YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODk=",
		"security.device-token.key-version=test"
})
class MotomateApplicationTests {

	@Test
	void contextLoads() {
	}

}
